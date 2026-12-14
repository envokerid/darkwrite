import { useTranslation } from "react-i18next";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  OynaButton,
} from "@/components/ui";
import { useClearTrashDialog } from "../hooks/use-trash-dialog";

export function ClearTrashDialog() {
  const { hideClearTrashDialog, open, clearTrash } = useClearTrashDialog();
  const { t } = useTranslation("translation", {
    keyPrefix: "ui.clearTrashDialog",
  });

  return (
    <AlertDialog open={open}>
      <AlertDialogContent className="max-w-96!">
        <AlertDialogTitle>{t("title")}</AlertDialogTitle>
        <AlertDialogDescription>{t("description")}</AlertDialogDescription>
        <div className="flex justify-end gap-2">
          <OynaButton onClick={() => hideClearTrashDialog()} className="w-1/2">
            {t("cancel")}
          </OynaButton>
          <OynaButton onClick={clearTrash} variant="danger" className="w-1/2">
            {t("clear")}
          </OynaButton>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
