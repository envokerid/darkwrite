import {
  Briefcase,
  FlaskConical,
  ImagePlay,
  Info,
  Keyboard,
  SwatchBook,
} from "lucide-react";
import About from "./about";
import AppearanceSettings from "./appearance-settings";
import MediaSettings from "./media-settings";
import WorkspaceSettings from "./workspace-settings";

export const TAB_TITLES = {
  workspace: "settings.workspace.title",
  appearance: "settings.appearance.title",
  media: "settings.media.title",
  //"shortcuts": "Shortcuts",
  //"experimental": "Experiments",
  about: "settings.about.title",
};

export type SETTINGS_PAGE = keyof typeof TAB_TITLES;

export const TAB_ICONS = {
  workspace: Briefcase,
  appearance: SwatchBook,
  media: ImagePlay,
  shortcuts: Keyboard,
  experimental: FlaskConical,
  about: Info,
};

export const SETTINGS_PAGES = {
  workspace: WorkspaceSettings,
  appearance: AppearanceSettings,
  media: MediaSettings,
  // shortcuts: "Shortcuts",
  // experimental: "Experiments",
  about: About,
};
