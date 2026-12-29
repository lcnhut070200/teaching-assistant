import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationPrevious,
  PaginationNext,
  PaginationLink,
} from "../ui/pagination";
const meta = {
  title: "UI/Pagination",
  parameters: { layout: "centered" },
  args: { showLabels: true },
  render: function Example({ showLabels }) {
    const [page, setPage] = useState(2);
    function link(n: number) {
      const disabled = n < 1 || n > 3;
      return {
        href: disabled ? undefined : "#trang-" + n,
        "aria-disabled": disabled || undefined,
        className: disabled ? "pointer-events-none opacity-50" : undefined,
        onClick: (e: React.MouseEvent) => {
          e.preventDefault();
          if (!disabled) setPage(n);
        },
      };
    }
    return (
      <Pagination aria-label="Trang tài liệu">
        <PaginationContent>
          <PaginationItem>
            <PaginationPrevious
              {...link(page - 1)}
              aria-label="Trang trước"
              text={showLabels ? "Trước" : ""}
            />
          </PaginationItem>
          {[1, 2, 3].map((n) => (
            <PaginationItem key={n}>
              <PaginationLink
                {...link(n)}
                aria-label={"Trang " + n}
                isActive={n === page}
              >
                {n}
              </PaginationLink>
            </PaginationItem>
          ))}
          <PaginationItem>
            <PaginationNext
              {...link(page + 1)}
              text={showLabels ? "Sau" : ""}
              aria-label="Trang sau"
            />
          </PaginationItem>
        </PaginationContent>
      </Pagination>
    );
  },
} satisfies Meta<{ showLabels: boolean }>;
export default meta;
export const Default: StoryObj<typeof meta> = { name: "Chọn trang" };
export const Compact: StoryObj<typeof meta> = {
  name: "Thu gọn",
  args: { showLabels: false },
};
