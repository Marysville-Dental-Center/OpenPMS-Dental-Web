// SPDX-License-Identifier: AGPL-3.0-or-later
// The addresses. What is built has a route of its own; every other address of docs/parity.md says where it is in the Windows app.
import {
  createRootRoute,
  createRoute,
  createRouter,
  type RouterHistory,
  redirect,
  useLocation,
} from "@tanstack/react-router";
import { Failed } from "../ui/States";
import { MenuPage } from "./MenuPage";
import { NoPage, NotBuilt, Where } from "./NotBuilt";
import { SidePanelProvider } from "./panel";
import { PatientProvider } from "./patient";
import { menus, nameOfPage, placeAt } from "./places";
import { troubleOf } from "./problems";
import { Shell } from "./Shell";

function Wrong({ error, reset }: { error: unknown; reset: () => void }) {
  const trouble = troubleOf(error);
  return (
    <Failed
      title={error instanceof TypeError || !(error instanceof Error) ? "This page has a fault" : trouble.title}
      request={trouble.request}
      onRetry={reset}
    >
      <p>
        The rest still works. If it happens again, use the Windows app for this and tell whoever looks after Open PMS.
      </p>
    </Failed>
  );
}

const root = createRootRoute({
  component: () => (
    <SidePanelProvider>
      <PatientProvider>
        <Shell />
      </PatientProvider>
    </SidePanelProvider>
  ),
  notFoundComponent: NoPage,
});

const home = createRoute({
  getParentRoute: () => root,
  path: "/",
  beforeLoad: () => {
    throw redirect({ to: "/appointments/book", replace: true });
  },
});

const menuRoutes = menus.map((name) =>
  createRoute({
    getParentRoute: () => root,
    path: `/${name.toLowerCase()}`,
    component: () => <MenuPage key={name} name={name} />,
  }),
);

const where = createRoute({
  getParentRoute: () => root,
  path: "/where/$id",
  component: function WhereIs() {
    return <Where id={where.useParams().id} />;
  },
});

function Later() {
  const path = useLocation({ select: (location) => location.pathname });
  const found = placeAt(path);
  if (!found) return <NoPage />;
  return <NotBuilt key={path} place={found.place} name={nameOfPage(found, path)} address={path} />;
}

const rest = createRoute({ getParentRoute: () => root, path: "$", component: Later });

const routeTree = root.addChildren([home, where, rest, ...menuRoutes]);

export const newRouter = (history?: RouterHistory) =>
  createRouter({
    routeTree,
    ...(history && { history }),
    defaultErrorComponent: Wrong,
    // Not the router's own: it would write addresses, and so the numbers of patients, into the browser's storage.
    scrollRestoration: false,
  });

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof newRouter>;
  }
}
