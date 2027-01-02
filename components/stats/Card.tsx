"use client";

import { useState, type ReactNode } from "react";
import { LuChartNoAxesColumn, LuTable } from "react-icons/lu";
import { SmallButton } from "./controls";

export type Table = {
  /** Cột đầu là tên dòng, các cột sau là số nên canh phải. */
  head: string[];
  rows: { key: string; cells: ReactNode[] }[];
};

/** Khung của một biểu đồ, luôn kèm nút đổi sang bảng số cho người không đọc được biểu đồ. */
export function Card({
  title,
  note,
  table,
  empty,
  actions,
  children,
  className = "",
}: {
  title: string;
  note?: ReactNode;
  table?: Table;
  empty?: boolean;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const [asTable, setAsTable] = useState(false);
  const showTable = asTable && table && !empty;

  return (
    <section
      className={`min-w-0 rounded-xl border border-primary/10 bg-surface p-4 sm:p-5 ${className}`}
    >
      <header className="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 className="font-semibold text-primary">{title}</h2>
          {note && <p className="mt-0.5 text-sm text-primary/60">{note}</p>}
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-2">
          {actions}
          {table && !empty && (
            <SmallButton onClick={() => setAsTable(!asTable)}>
              {asTable ? (
                <LuChartNoAxesColumn aria-hidden />
              ) : (
                <LuTable aria-hidden />
              )}
              {asTable ? "Biểu đồ" : "Bảng số"}
            </SmallButton>
          )}
        </div>
      </header>
      {empty ? (
        <p className="py-8 text-center text-sm text-primary/50">
          Chưa có số liệu trong khoảng này.
        </p>
      ) : showTable ? (
        <DataTable table={table} label={title} />
      ) : (
        children
      )}
    </section>
  );
}

function DataTable({ table, label }: { table: Table; label: string }) {
  return (
    <div className="max-h-96 overflow-auto">
      <table className="w-full text-sm" aria-label={label}>
        <thead className="sticky top-0 bg-surface">
          <tr className="border-b border-primary/15 text-left text-primary/60">
            {table.head.map((h, i) => (
              <th
                key={h}
                scope="col"
                className={`py-2 pr-3 font-medium last:pr-0 ${i > 0 ? "text-right" : ""}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row.key} className="border-b border-primary/5 last:border-0">
              {row.cells.map((cell, i) =>
                i === 0 ? (
                  <th
                    key={i}
                    scope="row"
                    className="py-1.5 pr-3 text-left font-normal text-primary"
                  >
                    {cell}
                  </th>
                ) : (
                  <td
                    key={i}
                    className="py-1.5 pr-3 text-right text-primary/80 tabular-nums last:pr-0"
                  >
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
