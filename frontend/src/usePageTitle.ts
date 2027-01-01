import { useEffect } from "react";

export function usePageTitle(page?: string) {
  useEffect(() => {
    if (!page) return;
    const previous = document.title;
    document.title = page + " | Sổ dạy học";
    return () => {
      document.title = previous;
    };
  }, [page]);
}
