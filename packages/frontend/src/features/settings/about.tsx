import {
  ArrowUpRightFromSquare,
  Code2,
  Lock,
  RotateCw,
  Scale,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { MinimalCard } from "@/components/ui/minimal-card";
import {
  selectClientInfo,
  selectUpdateData,
  selectUpdateStatus,
} from "@/features/client/store/client-selectors";
import { checkForUpdate } from "@/features/client/store/client-thunk";
import { useAppDispatch, useAppSelector } from "@/features/store/hooks";
import { cn } from "@/lib/utils";

function AboutButton(props: { children: React.ReactNode; href: string }) {
  return (
    <MinimalCard className="p-0">
      <a
        href={props.href}
        target="_blank"
        className="flex gap-2 items-center h-fit px-4 text-foreground py-2 w-full"
        rel="noopener"
      >
        {props.children}
      </a>
    </MinimalCard>
  );
}

export default function About() {
  const dispatch = useAppDispatch();
  const data = useAppSelector(selectClientInfo);
  const updateData = useAppSelector(selectUpdateData);
  const updateStatus = useAppSelector(selectUpdateStatus);
  const isFetching = updateStatus === "loading";
  const { t } = useTranslation();

  const checkUpdate = () => {
    dispatch(checkForUpdate());
  };
  return (
    <div className="w-full h-full flex flex-col justify-center items-center pt-3 gap-1">
      <img
        alt="Darkwrite Logo"
        src="darkwrite_icon.svg"
        className="size-24 drop-shadow-2xl"
      />
      <h1 className="text-3xl font-semibold flex items-end gap-2 mt-4">
        Darkwrite
        <span className="text-2xl text-foreground/70">{data?.version}</span>
      </h1>
      <span className="text-xs text-foreground/70">
        {data?.os} | Electron {data?.electronVersion} | Node {data?.nodeVersion}{" "}
        | {data?.isPackaged ? "Packaged" : "Unpackaged"}
      </span>
      <div className="gap-2 text-center grid w-full max-w-120 grid-cols-[1fr_1fr] items-center mt-4">
        {updateData ? (
          <MinimalCard className="col-span-2 px-4 py-2 flex justify-between items-center">
            {!updateData.updateAvailable ? (
              t("toast.update.upToDate")
            ) : (
              <>
                <span className="flex">
                  {t("toast.update.description", {
                    version: updateData.latest,
                  })}
                </span>
                <a
                  href={updateData.release_page}
                  className="text-primary-text hover:underline"
                >
                  {t("toast.update.releasePageButton")}
                </a>
              </>
            )}
          </MinimalCard>
        ) : (
          <MinimalCard className="col-span-2 p-0">
            <a
              className="cursor-pointer px-4 py-2 hover:underline flex items-center gap-2 justify-center"
              onClick={checkUpdate}
            >
              <RotateCw
                className={cn(isFetching && "animate-spin")}
                size={18}
              />
              {t("settings.about.checkUpdates")}
            </a>
          </MinimalCard>
        )}
        <AboutButton href="https://github.com/astudentinearth/darkwrite">
          <Code2 size={18} />
          {t("settings.about.sourceCode")}
        </AboutButton>
        <AboutButton href="https://darkwrite.app">
          <ArrowUpRightFromSquare size={18} />
          {t("settings.about.website")}
        </AboutButton>
        <AboutButton href="https://darkwrite.app/privacy">
          <Lock size={18} />
          {t("settings.about.privacy")}
        </AboutButton>
        <AboutButton href="https://github.com/astudentinearth/darkwrite/blob/dev/LICENSE">
          <Scale size={18} />
          {t("settings.about.license")}
        </AboutButton>
      </div>
    </div>
  );
}
