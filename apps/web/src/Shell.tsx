import { identity, regions } from '@awsome/shared';
import AppLayout from '@cloudscape-design/components/app-layout';
import Autosuggest, { type AutosuggestProps } from '@cloudscape-design/components/autosuggest';
import Box from '@cloudscape-design/components/box';
import BreadcrumbGroup from '@cloudscape-design/components/breadcrumb-group';
import HelpPanel from '@cloudscape-design/components/help-panel';
import SideNavigation, {
  type SideNavigationProps,
} from '@cloudscape-design/components/side-navigation';
import SpaceBetween from '@cloudscape-design/components/space-between';
import StatusIndicator from '@cloudscape-design/components/status-indicator';
import TopNavigation from '@cloudscape-design/components/top-navigation';
import { useEffect, useRef, useState } from 'react';
import { useAvailableUpdates } from './api.ts';
import { Outlet, useLocation, useMatches, useNavigate } from 'react-router';
import { ConnectionAlert } from './Connection.tsx';
import { UsageDataNotice } from './UsageDataNotice.tsx';
import { FlashMessages } from './flash.tsx';
import { localTime } from './format.ts';
import { DetailsPanel, PanelContext, type Panel } from './panel.tsx';
import { usePreference, useRecentServices, useRegion, useTheme } from './preferences.ts';
import { services, type NavigationItem, type PageHandle } from './services/index.ts';
import { UpdateDialog } from './UpdateDialog.tsx';
import { Welcome } from './Welcome.tsx';

const pages = [
  { path: '/', label: 'Console Home' },
  { path: '/settings', label: 'Settings' },
];
const searchTargets = [
  ...pages,
  ...services.map(({ name, navigation }) => ({ path: navigation[0].href, label: name })),
];
const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);

/** The current time, renewed when the minute changes. */
function useMinute() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setTimeout(() => setNow(new Date()), 60_000 - (Date.now() % 60_000));
    return () => clearTimeout(timer);
  }, [now]);
  return now;
}

export function Shell() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [region, setRegion] = useRegion();
  const now = useMinute();
  const { isDark, setTheme } = useTheme();
  const [, visit] = useRecentServices();
  const [userName, setUserName] = usePreference('userName');
  const [updating, setUpdating] = useState<string>();
  const updates = useAvailableUpdates().data ?? [];
  const updateTitle = `Update (${updates.map(({ name, version }) => (version ? `${name} ${version}` : name)).join(', ')})`;
  const [panel, setPanel] = useState<Panel>();
  const [panelOpen, setPanelOpen] = useState(true);
  const crumbs = useMatches().flatMap(({ pathname: path, handle, params }) => {
    if (!handle) return [];
    const { title, help } = handle as PageHandle;
    return [{ path, help, title: typeof title === 'string' ? title : title(params) }];
  });
  const help = crumbs.findLast((crumb) => crumb.help)?.help;
  const service = services.find(({ id }) => pathname.split('/')[1] === id);
  // Some services are part of another one's console, as in AWS.
  const home = services.find(({ id }) => id === service?.partOf) ?? service;
  const navigation: NavigationItem[] = home
    ? home.navigation
    : pages.map(({ path, label }) => ({ href: path, text: label }));

  const follow = (event: CustomEvent<{ href?: string; external?: boolean }>) => {
    if (!event.detail.href || event.detail.external) return;
    event.preventDefault();
    void navigate(event.detail.href);
  };

  useEffect(() => {
    if (service) visit(service.id);
    // Only a change of service counts as a visit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service]);

  return (
    <>
      <header id="top-navigation" style={{ position: 'sticky', top: 0, zIndex: 1002 }}>
        <TopNavigation
          identity={{ href: '/', title: identity.logoText, onFollow: follow }}
          search={<GlobalSearch />}
          utilities={[
            {
              type: 'menu-dropdown',
              text: 'Services',
              items: services.map(({ id, name, description, navigation: [start] }) => ({
                id,
                text: name,
                secondaryText: description,
                href: start.href,
              })),
              onItemFollow: follow,
            },
            {
              type: 'button',
              text: isDark ? 'Light mode' : 'Dark mode',
              onClick: () => setTheme(isDark ? 'light' : 'dark'),
            },
            {
              type: 'menu-dropdown',
              text: service?.global ? 'Global' : (region ?? 'Region'),
              ariaLabel: `Region: ${service?.global ? 'Global' : (region ?? 'loading')}`,
              ...(service?.global && {
                title: `${service.name} is global`,
                description: 'Your choice here applies to the other services.',
              }),
              items: regions.map(({ id, name, timeZone }) => ({
                itemType: 'checkbox' as const,
                id,
                text: name,
                secondaryText: `${id}, ${localTime(timeZone, now)}`,
                checked: id === region,
              })),
              onItemClick: ({ detail }) => setRegion(detail.id),
            },
            {
              type: 'button',
              iconName: 'settings',
              text: 'Settings',
              disableTextCollapse: false,
              href: '/settings',
              onFollow: follow,
            },
            {
              type: 'menu-dropdown',
              iconName: 'user-profile',
              text: userName || 'Local',
              ariaLabel: `Account menu of ${userName || 'the local user'}${updates.length ? ', update available' : ''}`,
              badge: updates.length > 0,
              title: userName || 'Local emulator',
              description: 'No sign-in required.',
              items: [
                ...(updates.length
                  ? [
                      {
                        id: 'update',
                        text: updateTitle,
                        iconName: 'download' as const,
                      },
                    ]
                  : []),
                { id: 'settings', text: 'Settings', href: '/settings' },
              ],
              onItemClick: ({ detail }) =>
                setUpdating(detail.id === 'update' ? updateTitle : undefined),
              onItemFollow: follow,
            },
          ]}
          i18nStrings={{
            searchIconAriaLabel: 'Search',
            searchDismissIconAriaLabel: 'Close search',
            overflowMenuTriggerText: 'More',
            overflowMenuTitleText: 'All',
            overflowMenuBackIconAriaLabel: 'Back',
            overflowMenuDismissIconAriaLabel: 'Close menu',
          }}
        />
      </header>
      {userName === null && <Welcome onDone={setUserName} />}
      {updating && <UpdateDialog title={updating} onClose={() => setUpdating(undefined)} />}
      <AppLayout
        headerSelector="#top-navigation"
        footerSelector="#footer"
        ariaLabels={{
          navigation: 'Side navigation',
          navigationToggle: 'Open side navigation',
          navigationClose: 'Close side navigation',
          notifications: 'Notifications',
          tools: 'Help panel',
          toolsToggle: 'Open help panel',
          toolsClose: 'Close help panel',
        }}
        navigation={
          <SideNavigation
            header={{
              href: home?.navigation[0].href ?? '/',
              text: home?.name ?? identity.displayName,
            }}
            activeHref={
              navigation.find(({ href }) => pathname === href || pathname.startsWith(`${href}/`))
                ?.href ?? pathname
            }
            onFollow={follow}
            items={withSections(navigation)}
          />
        }
        breadcrumbs={
          <BreadcrumbGroup
            ariaLabel="Breadcrumbs"
            onFollow={follow}
            items={[
              { text: identity.displayName, href: '/' },
              ...crumbs.map(({ title: text, path: href }) => ({ text, href })),
            ]}
          />
        }
        notifications={
          <SpaceBetween size="xs">
            <ConnectionAlert />
            <UsageDataNotice />
            <FlashMessages />
          </SpaceBetween>
        }
        tools={
          help ?? (
            <HelpPanel header={<h2>Connecting to an emulator</h2>}>
              <p>
                Your browser talks only to a local server, and that server talks to the emulator.
                Real AWS endpoints are always refused.
              </p>
              <h3>Start Floci</h3>
              <p>
                Run <Box variant="code">docker compose up -d</Box> in the project folder.
              </p>
              <h3>Use another address</h3>
              <p>
                Set <Box variant="code">AWS_ENDPOINT_URL</Box>. Hosts that are not loopback also
                need the <Box variant="code">--allow-endpoint</Box> flag.
              </p>
            </HelpPanel>
          )
        }
        {...(panel && { splitPanel: <DetailsPanel {...panel} /> })}
        splitPanelOpen={panelOpen}
        splitPanelPreferences={{ position: 'bottom' }}
        onSplitPanelToggle={({ detail }) => setPanelOpen(detail.open)}
        content={
          <PanelContext value={setPanel}>
            {/* Until the region is known, a form would send its changes without one. */}
            {service && !region ? (
              <StatusIndicator type="loading">Loading the region</StatusIndicator>
            ) : (
              <Outlet />
            )}
          </PanelContext>
        }
      />
      {/* Matches the Cloudscape page background, which does not reach below the app layout. */}
      <footer id="footer" style={{ backgroundColor: isDark ? '#161d26' : '#ffffff' }}>
        {pathname === '/' && (
          <Box padding={{ horizontal: 'l', vertical: 's' }} color="text-body-secondary">
            Not affiliated with Amazon Web Services.
          </Box>
        )}
      </footer>
    </>
  );
}

/** Puts links with the same heading below it. */
function withSections(navigation: NavigationItem[]) {
  const items: (SideNavigationProps.Link | SideNavigationProps.SectionGroup)[] = [];
  for (const { section, text, href } of navigation) {
    const link = { type: 'link' as const, text, href };
    const last = items.at(-1);
    if (!section) items.push(link);
    else if (last?.type === 'section-group' && last.title === section) {
      last.items = [...last.items, link];
    } else items.push({ type: 'section-group', title: section, items: [link] });
  }
  return items;
}

function GlobalSearch() {
  const navigate = useNavigate();
  const [value, setValue] = useState('');
  const input = useRef<AutosuggestProps.Ref>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <Autosuggest
      ref={input}
      value={value}
      onChange={({ detail }) => setValue(detail.value)}
      onSelect={({ detail }) => {
        const query = detail.value.trim().toLowerCase();
        const match =
          query && searchTargets.find(({ label }) => label.toLowerCase().includes(query));
        if (!match) return;
        setValue('');
        void navigate(match.path);
      }}
      options={searchTargets.map(({ label }) => ({ value: label }))}
      ariaLabel={`Search (${isMac ? 'Command' : 'Control'}+K)`}
      placeholder={`Search services and pages  [${isMac ? '⌘' : 'Ctrl+'}K]`}
      enteredTextLabel={(text) => `Search for "${text}"`}
      empty="No matches"
    />
  );
}
