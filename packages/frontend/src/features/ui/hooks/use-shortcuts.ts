import { useEffect } from "react";
import { toggleSidebar } from "@/context/local-state";
import { isCompactScreen } from "@/features/layout/hooks/use-is-compact";
import { setDrawerOpen, useLayoutStore } from "@/features/layout/layout-store";
import { showSearch } from "@/features/search/search-state";

export const useShortcuts = () => {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const cmd = (key: string) => {
        return e.key === key && (e.metaKey || e.ctrlKey);
      };
      const alt = (key: string) => {
        return e.key === key && e.altKey;
      };
      if (cmd("k")) {
        showSearch();
      } else if (alt("b")) {
        if (isCompactScreen())
          setDrawerOpen(!useLayoutStore.getState().isDrawerOpen);
        else toggleSidebar();
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);
};
