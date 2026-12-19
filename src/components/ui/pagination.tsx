import { Button } from "@/components/ui/button";

export function Pagination({
  page,
  pageCount,
  totalLabel,
  onPageChange,
  disabled,
}: {
  page: number;
  pageCount: number;
  totalLabel?: string;
  onPageChange: (page: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      {totalLabel ? (
        <p className="text-muted-foreground">{totalLabel}</p>
      ) : (
        <span />
      )}
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </Button>
        <span className="tabular-nums text-muted-foreground">
          Page {page} of {Math.max(pageCount, 1)}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || page >= pageCount}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
