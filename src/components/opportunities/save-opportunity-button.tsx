"use client";

import { useState, useTransition } from "react";
import { Bookmark } from "lucide-react";
import { toggleSaveOpportunityAction } from "@/app/opportunities/save-action";
import { Button } from "@/components/ui/button";

interface SaveOpportunityButtonProps {
  opportunityId: string;
  initialSaved: boolean;
}

export function SaveOpportunityButton({
  opportunityId,
  initialSaved,
}: SaveOpportunityButtonProps) {
  const [saved, setSaved] = useState(initialSaved);
  const [isPending, startTransition] = useTransition();

  return (
    <Button
      type="button"
      size="sm"
      variant={saved ? "default" : "outline"}
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          const res = await toggleSaveOpportunityAction(opportunityId);
          if (!res.error) {
            setSaved(res.saved);
          }
        })
      }
    >
      <Bookmark className="mr-1.5 h-3.5 w-3.5" />
      {saved ? "Saved" : "Save"}
    </Button>
  );
}
