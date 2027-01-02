// The trailer opens on YouTube in a tab of its own; Aerie itself loads nothing from there.
import React from "react";
import { Icon } from "@/components/primitives";
import type { TitleDetail } from "@/lib/media/titleTypes";

export function TrailerButton({ title }: { title: TitleDetail }) {
  if (!title.trailer) return null;
  return (
    <a className="btn btn-secondary title-action" href={title.trailer} target="_blank" rel="noopener noreferrer">
      <Icon name="smart_display" size={18} /> Trailer <Icon name="open_in_new" size={16} />
    </a>
  );
}
