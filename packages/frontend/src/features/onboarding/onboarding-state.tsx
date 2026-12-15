import { DEFAULT_THEMES, DEFAULT_WORKSPACE_NAME } from "@darkwrite/common";
import { okAsync } from "neverthrow";
import { create } from "zustand";
import { DarkwriteAPIClient } from "@/api/api-client";
import { InitialUserSettings } from "@/init";
import { applyTheme } from "@/lib/theme-util";

export interface IOnboardingState {
  workspaceName: string;
  setWorkspaceName: (name: string) => void;
  theme: string;
  enableUpdateCheck: boolean;
  /** The workspace this app joins when the server was set up from another
   * device. Onboarding leaves its name alone. */
  joining: string | null;
}

export const useOnboardingState = create<IOnboardingState>()((set, _get) => ({
  enableUpdateCheck: true,
  theme: "darkwrite-default",
  workspaceName: "",
  joining: null,
  setWorkspaceName: (name: string) =>
    set({
      workspaceName: name,
    }),
}));

export function setOnboardingTheme(theme: string) {
  useOnboardingState.setState({ theme });
  const _theme = DEFAULT_THEMES[theme];
  applyTheme(_theme);
}

/** Finds out whether another device already set up this server. */
export const loadOnboardingWorkspace = () =>
  DarkwriteAPIClient.workspace.getAll().map(({ workspaces }) => {
    const [first] = workspaces;
    const setUp =
      workspaces.length > 1 || (first && first.name !== DEFAULT_WORKSPACE_NAME);
    useOnboardingState.setState({ joining: setUp ? first.name : null });
  });

/** Gives the server's first workspace the name the user chose. */
const nameFirstWorkspace = () =>
  DarkwriteAPIClient.workspace
    .getAll()
    .map((w) => w.workspaces[0])
    .andThen((workspace) =>
      DarkwriteAPIClient.workspace.update(workspace.id, {
        name: useOnboardingState.getState().workspaceName,
      }),
    );

export function finishOnboarding() {
  const state = useOnboardingState.getState();
  return DarkwriteAPIClient.settings
    .getUserSettings()
    .map((prefs) => {
      prefs.appearance.darkColorScheme = state.theme;
      prefs.client.autoUpdateCheck = state.enableUpdateCheck;
      InitialUserSettings.settings = prefs;
      return prefs;
    })
    .andThen((prefs) =>
      DarkwriteAPIClient.settings.saveUserSettings(prefs).map(() => prefs),
    )
    .andThen(() => (state.joining !== null ? okAsync() : nameFirstWorkspace()))
    .andThen(DarkwriteAPIClient.onboarding.markFinished)
    .map(() => window.location.reload());
}
