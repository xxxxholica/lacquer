"use client";

import { Drawer } from "vaul";
import { ContextPlayerPane } from "@/components/player/ContextPlayerPane";

interface MobilePlayerSheetProps {
  readOnly?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAddNextFromNode: (parentNodeId: string) => void;
}

/** シートを閉じると再生も停止してアンマウントする設計とし、常駐ミニバーや PiP を不要にしている。 */
export function MobilePlayerSheet({
  readOnly = false,
  open,
  onOpenChange,
  onAddNextFromNode,
}: MobilePlayerSheetProps) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 bg-[#111111]/55 z-40" />
        <Drawer.Content className="fixed bottom-0 left-0 right-0 z-50 bg-white border-t-2 border-[#111111] max-h-[88dvh] flex flex-col outline-none pb-[env(safe-area-inset-bottom)]">
          <Drawer.Title className="sr-only">
            プレイヤーとライナーノーツ
          </Drawer.Title>
          <div className="bg-white pt-2 pb-0.5 flex items-center justify-center shrink-0">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label="プレイヤーシートを閉じる"
              className="py-1.5 px-6 flex items-center justify-center cursor-pointer"
            >
              <span
                aria-hidden="true"
                className="block w-9 h-1 bg-[#111111]/35"
              />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto min-h-0">
            {open ? (
              <ContextPlayerPane
                readOnly={readOnly}
                onAddNextFromNode={(id) => {
                  onOpenChange(false);
                  onAddNextFromNode(id);
                }}
                renderDesktopYouTube={true}
              />
            ) : null}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
