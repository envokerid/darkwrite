import data from "@emoji-mart/data";
import { init } from "emoji-mart";
import App from "./App";
import { DarkwriteAPIClient } from "./api/api-client";
import Onboarding from "./features/onboarding/onboarding";
import { loadOnboardingWorkspace } from "./features/onboarding/onboarding-state";
import "./globals.css";
import "./i18n";
import type { DwError } from "@darkwrite/common";
import { okAsync } from "neverthrow";
import { checkServer } from "./api/server/server-client";
import { flushPendingEditorSaves } from "./features/editor/store/editor-middleware";
import {
  InitializationFailureScreen,
  RootErrorBoundary,
} from "./features/error/root-error-boundary";
import { setupNativeApp } from "./features/mobile/native-app";
import { ConnectScreen } from "./features/server/components/connect-screen";
import { startLiveSync } from "./features/server/store/live-sync";
import {
  checkForUpdatesOnStartup,
  correctWorkspaceState,
  initializeUserPrefs,
  loadInitialChats,
  loadInitialClientInfo,
  loadInitialFileLinks,
  loadInitialNotes,
} from "./init";
import { initalizePlatform } from "./lib/platform";
import { ReactRootContainer } from "./react-root-helper";
import store from "./store";

const renderApp = () =>
  correctWorkspaceState(store)
    .andThen(loadInitialFileLinks)
    .andThen(loadInitialNotes)
    .andThen(loadInitialChats)
    .andThen(loadInitialClientInfo)
    .andThen(checkForUpdatesOnStartup)
    .andTee(startLiveSync)
    .andTee(() =>
      ReactRootContainer.root.render(
        <RootErrorBoundary>
          <App store={store} />
        </RootErrorBoundary>,
      ),
    );

const renderOnboarding = () =>
  loadOnboardingWorkspace().andTee(() =>
    ReactRootContainer.root.render(<Onboarding />),
  );

const startApp = () =>
  DarkwriteAPIClient.onboarding.isNewUser().andThen((isNew) => {
    if (isNew) return renderOnboarding();
    return renderApp().map(() => {});
  });

/** Connects to the server in the settings, or asks for one when there is
 * none or it can't be reached. */
const connectAndStart = () => {
  const settings = store.getState().settings;
  const server = settings.client.server;
  const askForServer = (error?: DwError) => {
    ReactRootContainer.root.render(
      <ConnectScreen settings={settings} error={error} />,
    );
    return okAsync(false);
  };
  if (!server) return askForServer();
  return checkServer(server.url, server.token)
    .map((health) => health.epoch)
    .orElse((error) => askForServer(error).map(() => null))
    .andThen((epoch) => {
      if (epoch === null) return okAsync();
      DarkwriteAPIClient.connect(server, epoch);
      return startApp().map(() => {});
    });
};

const initialize = async () => {
  if (window.isElectron) await window.initPreload();
  DarkwriteAPIClient.initialize();
  setupNativeApp();
  window.addEventListener("beforeunload", flushPendingEditorSaves);
  init({ data });
  initializeUserPrefs(store)
    .andThen(initalizePlatform)
    .andThen(connectAndStart)
    .orTee((err) =>
      ReactRootContainer.root.render(
        <InitializationFailureScreen error={err} />,
      ),
    );
};

initialize();
