"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  hideHeader?: boolean;
  allowLightDismiss?: boolean;
  maxWidthClass?: string;
  fullScreenOnMobile?: boolean;
  dialogClassName?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}

export function ModalDialog({
  open,
  onClose,
  title,
  hideHeader = false,
  allowLightDismiss = true,
  maxWidthClass = "max-w-2xl",
  fullScreenOnMobile = false,
  dialogClassName,
  bodyClassName,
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

  const frameClasses = fullScreenOnMobile
    ? `m-0 w-full ${maxWidthClass} h-[100dvh] max-h-[100dvh] border-0 shadow-none sm:m-auto sm:w-[calc(100%-1.5rem)] sm:max-h-[90dvh] sm:border-2 sm:border-[#111111] sm:shadow-[6px_6px_0px_#111111]`
    : `m-auto w-[calc(100%-1.5rem)] ${maxWidthClass} max-h-[90dvh] border-2 border-[#111111] shadow-[6px_6px_0px_#111111]`;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({
        closedby: allowLightDismiss ? "any" : "closerequest",
      } as Record<string, string>)}
      className={`${frameClasses} bg-white text-[#111111] p-0 open:flex open:flex-col ${dialogClassName ?? ""}`.trim()}
    >
      {hideHeader ? (
        <h2 id={titleId} className="sr-only">
          {title}
        </h2>
      ) : (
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
      )}

      <div
        className={
          bodyClassName ?? "flex-1 overflow-y-auto overflow-x-hidden min-h-0"
        }
      >
        {children}
      </div>
    </dialog>
  );
}
