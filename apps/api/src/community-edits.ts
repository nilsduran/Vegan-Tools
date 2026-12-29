/**
 * @file community-edits.ts
 * @description What people correct about restaurants, dishes and scanned products, and the restaurants they add.
 *
 * Every change is a row that is never rewritten, and the record everyone sees is computed from the
 * rows on top of the provider's data: the last change to each field wins, whoever made it, and any
 * change can be undone (docs/backup.md).
 */

import {
  evaluateOpeningHours,
  getRestaurantDiet,
  type MenuDraft,
  type MenuItem,
  type ProductCorrection,
  type RestaurantCandidate,
} from "@vegan-tools/domain";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isSamePlace, metersBetween, normalizeVenueName, SAME_PLACE_RADIUS_METERS } from "./curated-restaurants.js";
import { coreName, searchText } from "./search-text.js";
import { getSupabaseClient } from "./supabase.js";

export const DAILY_EDIT_LIMIT = 20;

/** How long an undone change can still be seen. */
const REFRESH_MS = 60_000;
const READ_TIMEOUT_MS = 4_000;
const PAGE_SIZE = 1_000;

const DIET_LEVELS = ["veg_friendly", "vegetarian", "vegan"] as const;
export type PlaceDiet = (typeof DIET_LEVELS)[number];

/** What a correction says about a dish. A field that is missing is removed from the dish. */
export type DishChanges = Pick<
  MenuItem,
  "verdict" | "reason" | "reasonCa" | "modificationNote" | "modificationNoteCa" | "modifiableTo" | "modifications"
> & {
  /** Where it is in the menu, to tell two dishes with the same name apart. */
  section?: string;
};

export interface EditChanges {
  name?: string;
  address?: string;
  /** Empty: the place has none. */
  websiteUrl?: string;
  openingHours?: string;
  diet?: PlaceDiet;
  closed?: true;
  /** The place did not exist before: this row creates it. */
  added?: true;
  dish?: DishChanges;
}

/** The place as its provider describes it. */
export type EditedPlace = Pick<RestaurantCandidate, "id" | "name" | "latitude" | "longitude">;

export interface NewPlaceEdit {
  place: EditedPlace;
  dish?: string;
  userId: string;
  changes: EditChanges;
  note?: string;
}

export interface NewProductEdit {
  /** The barcode, as it was scanned. */
  productCode: string;
  userId: string;
  /** Always the whole answer, so the last change to a product is the one that counts. */
  changes: Omit<ProductCorrection, "correctedAt">;
  note?: string;
}

export type NewCommunityEdit = NewPlaceEdit | NewProductEdit;

interface SavedEdit {
  id: number;
  /** Empty when the account was deleted. */
  userId?: string;
  createdAt: string;
}

export type PlaceEdit = Omit<NewPlaceEdit, "userId"> & SavedEdit;
export type ProductEdit = Omit<NewProductEdit, "userId"> & SavedEdit;
export type CommunityEdit = PlaceEdit | ProductEdit;

export interface CommunityEditStore {
  /** The changes that are not undone, oldest first. */
  list(): Promise<CommunityEdit[]>;
  /** False when the account has reached its daily limit. Throws when it could not be saved. */
  add(edit: NewCommunityEdit): Promise<boolean>;
  listByUser(userId: string): Promise<CommunityEdit[]>;
  /** Keeps the account's corrections without its id or its notes. */
  forgetUser(userId: string): Promise<void>;
}

export class MemoryCommunityEditStore implements CommunityEditStore {
  edits: CommunityEdit[] = [];
  private nextId = 1;

  async list() {
    return [...this.edits];
  }

  async add(edit: NewCommunityEdit) {
    const since = Date.now() - 24 * 60 * 60 * 1000;
    const today = this.edits.filter((e) => e.userId === edit.userId && Date.parse(e.createdAt) > since);
    if (today.length >= DAILY_EDIT_LIMIT) return false;
    this.edits.push({ ...edit, id: this.nextId++, createdAt: new Date().toISOString() });
    return true;
  }

  async listByUser(userId: string) {
    return this.edits.filter((edit) => edit.userId === userId);
  }

  async forgetUser(userId: string) {
    this.edits = this.edits.map((edit) => (edit.userId === userId ? { ...edit, userId: undefined, note: undefined } : edit));
  }
}

type EditRow = {
  id: number;
  dish: string | null;
  user_id: string | null;
  note: string | null;
  created_at: string;
} & (
  | { product_code: null; place_id: string; place_name: string; latitude: number; longitude: number; changes: EditChanges }
  | { product_code: string; changes: ProductEdit["changes"] }
);

const COLUMNS = "id,product_code,place_id,place_name,latitude,longitude,dish,user_id,changes,note,created_at";

function fromRow(row: EditRow): CommunityEdit {
  const saved = { id: row.id, userId: row.user_id ?? undefined, note: row.note ?? undefined, createdAt: row.created_at };
  if (row.product_code !== null) return { ...saved, productCode: row.product_code, changes: row.changes };
  return {
    ...saved,
    place: { id: row.place_id, name: row.place_name, latitude: row.latitude, longitude: row.longitude },
    dish: row.dish ?? undefined,
    changes: row.changes,
  };
}

export class SupabaseCommunityEditStore implements CommunityEditStore {
  constructor(private readonly client: SupabaseClient) {}

  async list() {
    const edits: CommunityEdit[] = [];
    // Supabase returns at most 1,000 rows per request.
    for (;;) {
      const { data, error } = await this.client
        .from("community_edits")
        .select(COLUMNS)
        .is("undone_at", null)
        .gt("id", edits.at(-1)?.id ?? 0)
        .order("id")
        .limit(PAGE_SIZE)
        .abortSignal(AbortSignal.timeout(READ_TIMEOUT_MS));
      if (error) throw new Error(`Community edits could not be read: ${error.message}`);
      edits.push(...(data as EditRow[]).map(fromRow));
      if (data.length < PAGE_SIZE) return edits;
    }
  }

  async add(edit: NewCommunityEdit) {
    const about = "productCode" in edit ? { productCode: edit.productCode } : { place: edit.place, dish: edit.dish };
    const { data, error } = await this.client.rpc("add_community_edit", {
      p_place_id: about.place?.id ?? null,
      p_place_name: about.place?.name ?? null,
      p_latitude: about.place?.latitude ?? null,
      p_longitude: about.place?.longitude ?? null,
      p_dish: about.dish ?? null,
      p_product_code: about.productCode ?? null,
      p_user_id: edit.userId,
      p_changes: edit.changes,
      p_note: edit.note ?? null,
      p_daily_limit: DAILY_EDIT_LIMIT,
    });
    if (error) throw new Error(`Community edit could not be saved: ${error.message}`);
    return data !== null;
  }

  async listByUser(userId: string) {
    const { data, error } = await this.client.from("community_edits").select(COLUMNS).eq("user_id", userId).order("id");
    if (error) throw new Error(`Community edits could not be read: ${error.message}`);
    return (data as EditRow[]).map(fromRow);
  }

  async forgetUser(userId: string) {
    const { error } = await this.client.from("community_edits").update({ user_id: null, note: null }).eq("user_id", userId);
    if (error) throw new Error(`Community edits could not be anonymised: ${error.message}`);
  }
}

/** "Canelons d'espinacs" and "canelons d espinacs" are the same dish. */
export const dishKey = (name: string) => normalizeVenueName(name) || name.trim();

/** A 12-digit UPC and the same code read as a 13-digit EAN, with a zero in front, are one product. */
const productKey = (code: string) => code.replace(/^0+/, "");

const sectionKey = (section: MenuDraft["sections"][number]) => dishKey(section.name);

/** The section a dish is in, as `DishChanges` keeps it. */
export function sectionOf(menu: MenuDraft, dishId: string): string | undefined {
  const section = menu.sections.find(({ items }) => items.some(({ id }) => id === dishId));
  return section && sectionKey(section);
}

function dietLevel(restaurant: RestaurantCandidate): number {
  const diet = getRestaurantDiet(restaurant);
  return diet === "all_vegan" ? 2 : diet === "vegetarian" ? 1 : 0;
}

export interface ShownPlace {
  restaurant: RestaurantCandidate;
  closed: boolean;
  /** When people last said that the place is less vegan than its provider does, if it still holds. */
  loweredAt?: string;
}

/** The changes at one moment, ready to put on top of what the providers say. */
export class EditSnapshot {
  private readonly byId = new Map<string, PlaceEdit[]>();
  private readonly byName = new Map<string, PlaceEdit[]>();
  private readonly closedByCoreName = new Map<string, PlaceEdit[]>();
  private readonly byProduct = new Map<string, ProductEdit>();

  /** `complete` is false when the changes could not be read: then nothing can be taken for granted. */
  constructor(
    readonly edits: CommunityEdit[],
    readonly complete = true,
  ) {
    const push = (map: Map<string, PlaceEdit[]>, key: string, edit: PlaceEdit) => {
      const list = map.get(key);
      if (list) list.push(edit);
      else map.set(key, [edit]);
    };
    for (const edit of edits) {
      if ("productCode" in edit) {
        this.byProduct.set(productKey(edit.productCode), edit);
        continue;
      }
      push(this.byId, edit.place.id, edit);
      push(this.byName, normalizeVenueName(edit.place.name), edit);
      if (edit.changes.closed) push(this.closedByCoreName, searchText(coreName(edit.place.name)), edit);
    }
  }

  /** The same venue has another id in each provider: it is also found by name and position. */
  private editsOf(place: EditedPlace): PlaceEdit[] {
    const own = this.byId.get(place.id) ?? [];
    const namesakes = (this.byName.get(normalizeVenueName(place.name)) ?? []).filter(
      (edit) => edit.place.id !== place.id && isSamePlace(edit.place, place),
    );
    // The bundled list may call a closed "Bella's" "Restaurante Bella's": a closure reaches it too.
    const closures = (this.closedByCoreName.get(searchText(coreName(place.name))) ?? []).filter(
      (edit) =>
        edit.place.id !== place.id &&
        !namesakes.includes(edit) &&
        (place.id.startsWith("overture-") || edit.place.id.startsWith("overture-")) &&
        metersBetween(edit.place, place) <= SAME_PLACE_RADIUS_METERS,
    );
    const others = [...namesakes, ...closures];
    return others.length > 0 ? [...own, ...others].sort((a, b) => a.id - b.id) : own;
  }

  /** What the last person to correct a product said. */
  product(code: string): ProductCorrection | undefined {
    const edit = this.byProduct.get(productKey(code));
    return edit && { ...edit.changes, correctedAt: edit.createdAt };
  }

  hasEdits(place: EditedPlace): boolean {
    return this.editsOf(place).length > 0;
  }

  place(base: RestaurantCandidate): ShownPlace {
    const edits = this.editsOf(base).filter((edit) => !edit.dish);
    if (edits.length === 0) return { restaurant: base, closed: false };

    const shown: RestaurantCandidate = { ...base };
    const baseLevel = dietLevel(base);
    let level = baseLevel;
    let dietSaid = false;
    let loweredAt: string | undefined;
    let closed = false;

    for (const { changes, createdAt } of edits) {
      if (changes.closed) closed = true;
      if (changes.diet) {
        const claimed = DIET_LEVELS.indexOf(changes.diet);
        if (claimed < level) loweredAt = createdAt;
        level = claimed;
        dietSaid = true;
      }
      if (changes.added) continue;
      if (changes.name) shown.name = changes.name;
      if (changes.address) shown.address = changes.address;
      if (changes.websiteUrl !== undefined) shown.websiteUrl = changes.websiteUrl || undefined;
      if (changes.openingHours !== undefined) {
        shown.openingHours = changes.openingHours || undefined;
        shown.isOpenNow = evaluateOpeningHours(shown.openingHours);
      }
    }

    if (!dietSaid) {
      // Writing "vegan" in a name is not saying that the place is, nor that it has options.
      if (dietLevel(shown) > baseLevel || (getRestaurantDiet(shown) && !getRestaurantDiet(base))) {
        shown.isVegan = false;
        shown.isVegetarian = baseLevel === 1;
      }
      return { restaurant: shown, closed };
    }
    shown.isVegan = level === 2;
    shown.isVegetarian = level >= 1;
    if (level < 2) {
      if (shown.isFeatured) shown.isFeatured = false;
      const claims = level === 1 ? ["vegan"] : ["vegan", "vegetarian"];
      shown.tags = shown.tags?.filter((tag) => !claims.includes(tag.toLowerCase().replace(/^diet:(.+)=only$/, "$1")));
      if (claims.includes((shown.cuisine ?? "").toLowerCase())) shown.cuisine = undefined;
    }
    return { restaurant: shown, closed, loweredAt: level < baseLevel ? loweredAt : undefined };
  }

  /** The places of a list as everyone sees them, without the closed ones. */
  places(list: RestaurantCandidate[]): RestaurantCandidate[] {
    return list.map((item) => this.place(item)).filter(({ closed }) => !closed).map(({ restaurant }) => restaurant);
  }

  /** The restaurants people have added, as they were added. */
  added(): RestaurantCandidate[] {
    return this.edits.flatMap((edit) => ("place" in edit && edit.changes.added ? [edit] : [])).map(({ place, changes }) => ({
      ...place,
      address: changes.address ?? "",
      websiteUrl: changes.websiteUrl || undefined,
      mapUrl: `https://www.google.com/maps/search/?api=1&query=${place.latitude},${place.longitude}`,
      provider: "custom",
      isFeatured: false,
      isVegan: false,
      isVegetarian: false,
    }));
  }

  /** A place's menu with the dishes that people have corrected. */
  menu(place: EditedPlace, menu: MenuDraft): MenuDraft {
    // The last one first: it is the one that counts.
    const corrections = this.editsOf(place).filter(({ dish, changes }) => dish && changes.dish).reverse();
    if (corrections.length === 0) return menu;
    const sectionsWith = (dish: string) =>
      menu.sections.filter(({ items }) => items.some((item) => dishKey(item.originalName || item.name) === dish)).map(sectionKey);
    return {
      ...menu,
      sections: menu.sections.map((section) => ({
        ...section,
        items: section.items.map((item) => {
          const key = dishKey(item.originalName || item.name);
          const correction = corrections.find(({ dish, changes }) => {
            if (dish !== key) return false;
            const sections = sectionsWith(key);
            if (sections.length === 1 || changes.dish?.section === sectionKey(section)) return true;
            // Not known which of the dishes with this name it was: only a warning may reach them all.
            return !sections.includes(changes.dish?.section ?? "") && !changes.dish?.verdict.endsWith("vegan");
          })?.changes.dish;
          if (!correction) return item;
          const { verdict, reason, reasonCa, modificationNote, modificationNoteCa, modifiableTo, modifications } = correction;
          return { ...item, verdict, reason, reasonCa, modificationNote, modificationNoteCa, modifiableTo, modifications };
        }),
      })),
    };
  }
}

export class CommunityEdits {
  private cached: EditSnapshot | undefined;
  private expiresAt = 0;
  private loading: Promise<EditSnapshot> | undefined;

  constructor(
    readonly store: CommunityEditStore,
    private readonly refreshMs = REFRESH_MS,
  ) {}

  /**
   * The current changes. When they cannot be read, the last ones known: the map must not stop because
   * the database does.
   */
  async current(onError?: (error: unknown) => void): Promise<EditSnapshot> {
    if (this.cached && Date.now() < this.expiresAt) return this.cached;
    this.loading ??= this.store
      .list()
      .then((edits) => new EditSnapshot(edits))
      .catch((error: unknown) => {
        onError?.(error);
        return this.cached ?? new EditSnapshot([], false);
      })
      .then((snapshot) => {
        this.cached = snapshot;
        this.expiresAt = Date.now() + this.refreshMs;
        return snapshot;
      })
      .finally(() => {
        this.loading = undefined;
      });
    return this.loading;
  }

  /** False when the account has reached its daily limit. Throws when it could not be saved. */
  async add(edit: NewCommunityEdit): Promise<boolean> {
    const saved = await this.store.add(edit);
    // A read that started before this change does not have it.
    await this.loading;
    if (saved) {
      // In case it cannot be read again now: whoever made it must see it.
      const known = this.cached?.edits ?? [];
      const own = { ...edit, id: (known.at(-1)?.id ?? 0) + 1, createdAt: new Date().toISOString() };
      this.cached = new EditSnapshot([...known, own], this.cached?.complete ?? false);
    }
    this.expiresAt = 0;
    return saved;
  }
}

export function createCommunityEdits(): CommunityEdits {
  const client = getSupabaseClient();
  return new CommunityEdits(client ? new SupabaseCommunityEditStore(client) : new MemoryCommunityEditStore());
}
