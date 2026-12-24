"use client";

import { Plus, Trash2 } from "lucide-react";

export interface SpecRow {
  key: string;
  value: string;
}

interface SpecsEditorProps {
  rows: SpecRow[];
  onChange: (rows: SpecRow[]) => void;
}

export function SpecsEditor({ rows, onChange }: SpecsEditorProps) {
  function updateRow(index: number, field: "key" | "value", val: string) {
    const next = rows.map((row, idx) =>
      idx === index ? { ...row, [field]: val } : row
    );
    onChange(next);
  }

  function addRow() {
    onChange([...rows, { key: "", value: "" }]);
  }

  function removeRow(index: number) {
    onChange(rows.filter((_, idx) => idx !== index));
  }

  return (
    <div className="space-y-3">
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-500">
          No specifications yet. Add key-value attributes like Model, Weight, Rating, or Dimensions.
        </p>
      ) : (
        <div className="space-y-2">
          {rows.map((row, index) => (
            <div key={index} className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={row.key}
                onChange={(e) => updateRow(index, "key", e.target.value)}
                placeholder="Attribute (e.g. Weight)"
                aria-label={`Specification key ${index + 1}`}
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              />
              <input
                type="text"
                value={row.value}
                onChange={(e) => updateRow(index, "value", e.target.value)}
                placeholder="Value (e.g. 14.2 kg)"
                aria-label={`Specification value ${index + 1}`}
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              />
              <button
                type="button"
                onClick={() => removeRow(index)}
                aria-label={`Remove specification ${index + 1}`}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}

      <button
        type="button"
        onClick={addRow}
        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        Add Specification
      </button>
    </div>
  );
}
