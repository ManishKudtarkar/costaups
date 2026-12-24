"use client";

import Image from "next/image";
import { ImagePlus, Loader2, Trash2, Upload } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { extractStoragePath } from "@/lib/utils";

const ALLOWED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
];
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

interface ImageUploaderProps {
  value: string;
  onChange: (url: string) => void;
  slugHint?: string;
}

export function ImageUploader({ value, onChange, slugHint }: ImageUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const uploadFile = useCallback(
    async (file: File) => {
      setError(null);
      if (!ALLOWED_TYPES.includes(file.type)) {
        setError("Only JPEG, PNG, WebP, GIF, or AVIF images are allowed.");
        return;
      }
      if (file.size > MAX_BYTES) {
        setError("Image must be 5 MB or smaller.");
        return;
      }

      setUploading(true);
      try {
        const supabase = createClient();
        const ext = (file.name.split(".").pop() || "jpg")
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "");
        const safePrefix = (slugHint || "product")
          .toLowerCase()
          .replace(/[^a-z0-9-]/g, "")
          .slice(0, 48);
        const path = `${safePrefix}-${Date.now()}-${Math.random()
          .toString(36)
          .slice(2, 8)}.${ext}`;

        const { error: uploadErr } = await supabase.storage
          .from("product-images")
          .upload(path, file, {
            cacheControl: "31536000",
            contentType: file.type,
            upsert: false,
          });

        if (uploadErr) {
          throw uploadErr;
        }

        const {
          data: { publicUrl },
        } = supabase.storage.from("product-images").getPublicUrl(path);

        onChange(publicUrl);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Image upload failed. Please try again."
        );
      } finally {
        setUploading(false);
      }
    },
    [onChange, slugHint]
  );

  async function handleRemove() {
    setError(null);
    const oldPath = extractStoragePath(value);
    if (oldPath) {
      const supabase = createClient();
      await supabase.storage.from("product-images").remove([oldPath]);
    }
    onChange("");
  }

  return (
    <div className="space-y-3">
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files?.[0];
          if (file) void uploadFile(file);
        }}
        className={`relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition ${
          dragging
            ? "border-brand-500 bg-brand-50"
            : "border-slate-300 bg-slate-50 hover:border-brand-400 hover:bg-white"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={ALLOWED_TYPES.join(",")}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void uploadFile(file);
            e.target.value = "";
          }}
        />

        {value ? (
          <div className="flex w-full flex-col items-center gap-4 sm:flex-row">
            <div className="relative h-32 w-40 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white">
              <Image
                src={value}
                alt="Product preview"
                fill
                sizes="160px"
                className="object-contain p-2"
              />
            </div>
            <div className="flex-1 text-left">
              <p className="text-sm font-semibold text-slate-900">Image uploaded</p>
              <p className="mt-1 break-all text-xs text-slate-500">{value}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  Replace image
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleRemove();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Remove
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="py-4">
            {uploading ? (
              <Loader2
                className="mx-auto h-8 w-8 animate-spin text-brand-600"
                aria-hidden="true"
              />
            ) : (
              <ImagePlus
                className="mx-auto h-8 w-8 text-slate-400"
                aria-hidden="true"
              />
            )}
            <p className="mt-2 text-sm font-medium text-slate-700">
              {uploading
                ? "Uploading to Supabase Storage…"
                : "Drag and drop a product image, or click to browse"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              JPEG, PNG, WebP, GIF, or AVIF — max 5 MB
            </p>
          </div>
        )}
      </div>

      {error && (
        <p className="text-xs font-medium text-red-600" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
