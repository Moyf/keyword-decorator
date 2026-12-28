import { Modal } from "obsidian";

/** Modal.open() targets the active workspace window, which can differ from Settings. */
export class SettingsModal extends Modal {
  private dialog?: HTMLDialogElement;
  cleanup?: () => void;

  openIn(doc: Document) {
    if (doc === document && doc === activeDocument) { super.open(); return; }
    const dialog = this.dialog = doc.body.createEl("dialog");
    dialog.className = "kd-settings-dialog";
    dialog.appendChild(this.modalEl);
    dialog.addEventListener("cancel", event => { event.preventDefault(); this.close(); });
    dialog.addEventListener("click", event => { if (event.target === dialog) this.close(); });
    dialog.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        if (dialog.querySelector(".is-sorting")) return;
        event.stopPropagation();
        event.preventDefault();
        this.close();
      }
    });
    try {
      void this.onOpen();
      dialog.setAttribute("aria-label", this.titleEl.textContent ?? "");
      dialog.showModal();
    } catch (error) {
      this.close();
      throw error;
    }
  }

  close() {
    this.cleanup?.();
    this.cleanup = undefined;
    if (!this.dialog) { super.close(); return; }
    const dialog = this.dialog;
    this.dialog = undefined;
    dialog.close();
    dialog.remove();
    void this.onClose();
  }
}
