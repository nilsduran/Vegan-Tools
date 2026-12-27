import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Bookmark, Check, Folder, Heart, Plus, X } from "lucide-react";
import {
  createCustomList,
  isRestaurantInList,
  loadUserLists,
  toggleRestaurantInList,
  type UserRestaurantList,
} from "../utils/userLists";
import { tx } from "../i18n";
import { useDialog } from "../utils/dialog";
import "./ListSelectModal.css";

interface ListSelectModalProps {
  isOpen: boolean;
  restaurantId: string;
  restaurantName: string;
  onClose: () => void;
}

export function ListSelectModal({ isOpen, restaurantId, restaurantName, onClose }: ListSelectModalProps) {
  const [lists, setLists] = useState<UserRestaurantList[]>([]);
  const [isCreating, setIsCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setLists(loadUserLists());
    setIsCreating(false);
    setNewTitle("");
  }, [isOpen]);

  const dialogRef = useDialog(isOpen, onClose);

  if (!isOpen) return null;

  const toggle = (listId: string) => {
    toggleRestaurantInList(listId, restaurantId);
    setLists(loadUserLists());
  };

  const create = (event: FormEvent) => {
    event.preventDefault();
    if (!newTitle.trim()) return;
    toggle(createCustomList(newTitle.trim()).id);
    setIsCreating(false);
    setNewTitle("");
  };

  // Out of the map's panel: its blur filter would trap a fixed dialog inside it, under the header.
  return createPortal(
    <div className="sheet-backdrop" onClick={onClose} ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="list-modal-title">
      <div className="sheet" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-head">
          <div>
            <h2 id="list-modal-title">{tx("Save")} {restaurantName}</h2>
            <p>{tx("Choose one list or more")}</p>
          </div>
          <button type="button" className="sheet-close" onClick={onClose} aria-label={tx("Close")}>
            <X size={24} aria-hidden="true" />
          </button>
        </div>

        <div className="sheet-body">
          <ul className="card-list card-rows list-choice">
            {lists.map((list) => {
              const isIn = isRestaurantInList(list.id, restaurantId);
              const Icon = list.id === "liked" ? Heart : list.id === "want_to_go" ? Bookmark : Folder;
              return (
                <li key={list.id}>
                  <button type="button" aria-pressed={isIn} onClick={() => toggle(list.id)}>
                    <Icon size={21} aria-hidden="true" />
                    <span>{list.isDefault ? tx(list.title) : list.title}</span>
                    <em>{list.restaurantIds.length}</em>
                    <i>{isIn && <Check size={18} strokeWidth={3} aria-hidden="true" />}</i>
                  </button>
                </li>
              );
            })}
          </ul>

          {isCreating ? (
            <form className="field list-new" onSubmit={create}>
              <input type="text" placeholder={tx("List title")} aria-label={tx("List title")} value={newTitle} onChange={(event) => setNewTitle(event.target.value)} required autoFocus />
              <button type="submit" className="secondary-button" disabled={!newTitle.trim()}>{tx("Create")}</button>
            </form>
          ) : (
            <button type="button" className="secondary-button list-create" onClick={() => setIsCreating(true)}>
              <Plus size={20} aria-hidden="true" />
              <span>{tx("Create list")}</span>
            </button>
          )}
        </div>

        <div className="sheet-actions">
          <button type="button" className="primary-button" onClick={onClose}>{tx("Done")}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
