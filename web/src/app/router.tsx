// SPDX-License-Identifier: AGPL-3.0-or-later
// The addresses. Those of docs/parity.md lead to the page that a module has for them (built.ts).
import {
  createRootRoute,
  createRoute,
  createRouter,
  type RouterHistory,
  redirect,
  useLocation,
} from "@tanstack/react-router";
import { Suspense } from "react";
import { NoteHelp } from "../ui/noteHelp";
import { Loading } from "../ui/States";
import { pageParts } from "./built";
import { ClinicProvider } from "./clinicHere";
import { PracticeTime } from "./clock";
import { DoubtProvider } from "./doubt";
import { MenuPage } from "./MenuPage";
import { NoPage, NotBuilt, Where } from "./NotBuilt";
import { NoteTools } from "./NoteTools";
import { NoticeProvider } from "./notice";
import { SidePanelProvider } from "./panel";
import { PatientProvider } from "./patient";
import { type MenuName, menus, nameOfPage, openingOf, placeAt } from "./places";
import { Shell } from "./Shell";
import { Wrong } from "./Wrong";

const root = createRootRoute({
  component: () => (
    <PracticeTime>
      <SidePanelProvider>
        <ClinicProvider>
          <PatientProvider asksFirst>
            <NoticeProvider>
              <DoubtProvider>
                <NoteHelp value={NoteTools}>
                  <Shell />
                </NoteHelp>
              </DoubtProvider>
            </NoticeProvider>
          </PatientProvider>
        </ClinicProvider>
      </SidePanelProvider>
    </PracticeTime>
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

/** The patient without more: where a patient opens. */
const patient = createRoute({
  getParentRoute: () => root,
  path: "/patients/$number",
  beforeLoad: ({ params: { number } }) => {
    if (/^\d+$/.test(number)) throw redirect({ href: openingOf(Number(number)), replace: true });
  },
  // A word in the place of the number is a page of its own: /patients/add-family.
  component: () => <PlacePage />,
});

/** They are one page behind the gear: that of the place `setup`, as soon as a module has it, with the word as its `page`. */
const ofSetup: ReadonlySet<string> = new Set(["Lists", "Tools"]);

function SetupPart({ name }: { name: MenuName }) {
  const Page = pageParts.get("setup");
  return Page ? (
    <Suspense fallback={<Loading />}>
      <Page key={name} number={undefined} page={name.toLowerCase()} />
    </Suspense>
  ) : (
    <MenuPage key={name} name={name} />
  );
}

/** A menu that a module has a page for, as Reports, is that page. */
const menuRoutes = menus
  .filter((name) => !pageParts.ids.includes(name.toLowerCase()))
  .map((name) =>
    createRoute({
      getParentRoute: () => root,
      path: `/${name.toLowerCase()}`,
      component: () => (ofSetup.has(name) ? <SetupPart name={name} /> : <MenuPage key={name} name={name} />),
    }),
  );

const where = createRoute({
  getParentRoute: () => root,
  path: "/where/$id",
  component: function WhereIs() {
    return <Where id={where.useParams().id} />;
  },
});

/** Every page of a module, by the place its address belongs to. What isn't built says where it is in the Windows app. */
function PlacePage() {
  const path = useLocation({ select: (location) => location.pathname });
  const found = placeAt(path);
  if (!found) return <NoPage />;
  const Page = pageParts.get(found.place.id);
  if (Page)
    return (
      <Suspense fallback={<Loading />}>
        <Page key={`${found.place.id} ${found.number ?? ""}`} number={found.number} page={found.page} />
      </Suspense>
    );
  return <NotBuilt key={path} place={found.place} name={nameOfPage(found, path)} address={path} />;
}

const rest = createRoute({ getParentRoute: () => root, path: "$", component: PlacePage });

const routeTree = root.addChildren([home, patient, where, rest, ...menuRoutes]);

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
