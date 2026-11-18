"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  allowLightDismiss?: boolean;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export function ModalDialog({
  open,
  onClose,
  title,
  allowLightDismiss = true,
  maxWidthClass = "max-w-2xl",
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Native close/cancel & Safari fallback for closedby="any"
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = "";
      onCloseRef.current();
    };

    dialog.addEventListener("close", handleClose);

    let cleanupFallback: (() => void) | undefined;
    if (allowLightDismiss && !("closedBy" in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const rect = dialog.getBoundingClientRect();
        return (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        );
      };
      const onPointerDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onPointerUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e) && dialog.open) {
          dialog.close();
        }
        pressedOutside = false;
      };
      dialog.addEventListener("pointerdown", onPointerDown);
      dialog.addEventListener("pointerup", onPointerUp);
      cleanupFallback = () => {
        dialog.removeEventListener("pointerdown", onPointerDown);
        dialog.removeEventListener("pointerup", onPointerUp);
      };
    }

    return () => {
      dialog.removeEventListener("close", handleClose);
      if (cleanupFallback) cleanupFallback();
    };
  }, [allowLightDismiss]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({
        closedby: allowLightDismiss ? "any" : "closerequest",
      } as Record<string, string>)}
      className={`m-auto w-[calc(100%-1.5rem)] ${maxWidthClass} max-h-[90dvh] bg-white text-[#111111] border-2 border-[#111111] shadow-[6px_6px_0px_#111111] p-0 open:flex open:flex-col`}
    >
      <header className="px-3.5 sm:px-4 py-2.5 border-b border-[#111111] bg-[#FAFAFA] flex items-center justify-between gap-4 shrink-0">
        <h2
          id={titleId}
          className="text-[13px] sm:text-sm font-bold text-[#111111] truncate"
        >
          {title}
        </h2>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="モーダルを閉じる"
          className="w-7 h-7 border border-[#111111] bg-white hover:bg-[#111111] hover:text-white flex items-center justify-center transition-colors shrink-0 focus:outline-none focus-visible:outline-2 focus-visible:outline-[#111111] focus-visible:outline-offset-2"
        >
          <X className="w-4 h-4" />
        </button>
      </header>

      <div className="flex-1 overflow-y-auto overflow-x-hidden min-h-0">{children}</div>
    </dialog>
  );
}
