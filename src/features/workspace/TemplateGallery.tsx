import { Sparkles } from "lucide-react";
import { TEMPLATE_CATALOG } from "@shared/templates";
import { Button } from "@/components/ui/button";
import { MapThumbnail } from "./MapThumbnail";

export function TemplateGallery({
  onUse,
  pending,
}: {
  onUse: (templateId: string) => void;
  pending: boolean;
}) {
  return (
    <div className="animate-oxy-fade grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {TEMPLATE_CATALOG.map((template) => (
        <div
          key={template.id}
          className="flex flex-col rounded-xl border border-dash-border bg-dash-card/50 p-3 transition-colors hover:border-[#3a3a42]"
        >
          <MapThumbnail
            seed={template.id}
            accent={template.accent}
            className="aspect-[16/9] w-full"
          />
          <div className="flex-1 px-1 pt-3">
            <h3 className="text-[13px] font-medium text-dash-text">
              {template.name}
            </h3>
            <p className="mt-1 text-[11px] leading-relaxed text-dash-muted">
              {template.description}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="mt-3 w-full"
            disabled={pending}
            onClick={() => onUse(template.id)}
          >
            <Sparkles className="size-3.5" />
            Use template
          </Button>
        </div>
      ))}
    </div>
  );
}
