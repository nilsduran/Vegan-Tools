/** The person's lists: each one opens with its places. «Liked» and «Want to go» are always there. */
import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { Bookmark, ChevronRight, Folder, Heart, Plus, X } from "lucide-react";
import { shortAddress } from "@vegan-tools/domain";
import { tx } from "../i18n";
import { getCuisineIcon } from "../utils/cuisine-icon";
import { useDialog } from "../utils/dialog";
import { findKnownPlace } from "../utils/known-place";
import {
  createCustomList,
  deleteCustomList,
  loadUserLists,
  removeRestaurantFromList,
  type UserRestaurantList,
} from "../utils/userLists";
import { CuisineGlyph } from "./CuisineGlyph";

const nameOf = (list: UserRestaurantList) =>
  list.id === "liked" ? tx("Liked") : list.id === "want_to_go" ? tx("Want to go") : list.title;

function ListSheet({ list, nameOfPlace, onClose }: { list: UserRestaurantList; nameOfPlace: (id: string) => string; onClose: () => void }) {
  const dialogRef = useDialog(true, onClose);

  const remove = () => {
    if (!confirm(`${tx("Delete list")} "${list.title}"?`)) return;
    deleteCustomList(list.id);
    onClose();
  };

  return createPortal(
    <div ref={dialogRef} tabIndex={-1} className="sheet-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="list-title">
      <div className="sheet" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-head">
          <h2 id="list-title">{nameOf(list)}</h2>
          <button type="button" className="sheet-close" onClick={onClose} aria-label={tx("Close")}>
            <X size={24} aria-hidden="true" />
          </button>
        </div>
        <div className="sheet-body">
          {list.restaurantIds.length === 0 ? (
            <p className="list-empty">{tx("No restaurants in this list yet.")}</p>
          ) : (
            <ul className="card-list">
              {list.restaurantIds.map((id) => {
                const place = findKnownPlace(id);
                return (
                  <li key={id} className="list-place">
                    <Link to={`/restaurant/${encodeURIComponent(id)}`}>
                      {place ? <CuisineGlyph emoji={getCuisineIcon(place)} size={26} /> : <CuisineGlyph name="fork" size={26} />}
                      <span>
                        <b>{nameOfPlace(id)}</b>
                        {place?.address && <small>{shortAddress(place.address)}</small>}
                      </span>
                    </Link>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`${tx("Remove from list")}: ${nameOfPlace(id)}`}
                      onClick={() => removeRestaurantFromList(list.id, id)}
                    >
                      <X size={20} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {!list.isDefault && <button type="button" className="list-delete" onClick={remove}>{tx("Delete list")}</button>}
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function UserListsSection({ nameOfPlace }: { nameOfPlace: (id: string) => string }) {
  const [lists, setLists] = useState<UserRestaurantList[]>(loadUserLists);
  const [openId, setOpenId] = useState<string>();
  const [isCreating, setIsCreating] = useState(false);
  const [title, setTitle] = useState("");
  const openList = lists.find((list) => list.id === openId);

  useEffect(() => {
    const refresh = () => setLists(loadUserLists());
    window.addEventListener("vt-user-lists-updated", refresh);
    return () => window.removeEventListener("vt-user-lists-updated", refresh);
  }, []);

  const create = (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return;
    createCustomList(title.trim());
    setLists(loadUserLists());
    setTitle("");
    setIsCreating(false);
  };

  return (
    <section>
      <div className="profile-heading">
        <h2>{tx("Lists")}</h2>
        <button type="button" className="text-button" aria-expanded={isCreating} onClick={() => setIsCreating(!isCreating)}>
          {isCreating ? tx("Cancel") : <><Plus size={18} aria-hidden="true" />{tx("Create list")}</>}
        </button>
      </div>

      {isCreating && (
        <form className="new-list field" onSubmit={create}>
          <input type="text" value={title} onChange={(event) => setTitle(event.target.value)} placeholder={tx("List title")} aria-label={tx("List title")} required autoFocus />
          <button type="submit" className="primary-button" disabled={!title.trim()}>{tx("Save list")}</button>
        </form>
      )}

      <ul className="card-list profile-rows">
        {lists.map((list) => {
          const Icon = list.id === "liked" ? Heart : list.id === "want_to_go" ? Bookmark : Folder;
          return (
            <li key={list.id}>
              <button type="button" onClick={() => setOpenId(list.id)}>
                <Icon size={21} aria-hidden="true" />
                <span>{nameOf(list)}</span>
                <em>{list.restaurantIds.length}</em>
                <ChevronRight size={19} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>

      {openList && <ListSheet list={openList} nameOfPlace={nameOfPlace} onClose={() => { setOpenId(undefined); setLists(loadUserLists()); }} />}
    </section>
  );
}
