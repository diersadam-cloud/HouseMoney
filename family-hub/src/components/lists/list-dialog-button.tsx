"use client";
import { useState } from "react";
import { Plus, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ListForm, type ListMeta } from "./list-form";

export function ListDialogButton({ list, canAdults }: { list?: ListMeta; canAdults: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant={list ? "secondary" : "primary"} onClick={() => setOpen(true)}>
        {list ? <><Settings2 className="h-4 w-4" />List settings</> : <><Plus className="h-4 w-4" />New list</>}
      </Button>
      {open && <ListForm list={list} canAdults={canAdults} onDone={() => setOpen(false)} />}
    </Dialog>
  );
}
