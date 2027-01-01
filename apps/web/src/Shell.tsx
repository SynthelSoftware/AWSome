import { identity, regions } from '@awsome/shared';
import AppLayout from '@cloudscape-design/components/app-layout';
import Autosuggest, { type AutosuggestProps } from '@cloudscape-design/components/autosuggest';
import Box from '@cloudscape-design/components/box';
import BreadcrumbGroup from '@cloudscape-design/components/breadcrumb-group';
import HelpPanel from '@cloudscape-design/components/help-panel';
import SideNavigation from '@cloudscape-design/components/side-navigation';
import TopNavigation from '@cloudscape-design/components/top-navigation';
import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { ConnectionAlert } from './Connection.tsx';
import { useRegion, useTheme } from './preferences.ts';

const pages = [
  { path: '/', label: 'Console Home' },
  { path: '/settings', label: 'Settings' },
];
const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);

export function Shell() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [region, setRegion] = useRegion();
  const { isDark, setTheme } = useTheme();
  const page = pages.find(({ path }) => path === pathname);

  const follow = (event: CustomEvent<{ href?: string; external?: boolean }>) => {
    if (!event.detail.href || event.detail.external) return;
    event.preventDefault();
    void navigate(event.detail.href);
  };

  useEffect(() => {
    document.title = page ? `${page.label} | ${identity.displayName}` : identity.displayName;
  }, [page]);

  return (
    <>
      <header id="top-navigation" style={{ position: 'sticky', top: 0, zIndex: 1002 }}>
        <TopNavigation
          identity={{ href: '/', title: identity.logoText, onFollow: follow }}
          search={<GlobalSearch />}
          utilities={[
            {
              type: 'button',
              text: isDark ? 'Light mode' : 'Dark mode',
              onClick: () => setTheme(isDark ? 'light' : 'dark'),
            },
            {
              type: 'menu-dropdown',
              text: region ?? 'Region',
              ariaLabel: `Region: ${region ?? 'loading'}`,
              items: regions.map(({ id, name }) => ({
                itemType: 'checkbox' as const,
                id,
                text: name,
                secondaryText: id,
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
              text: 'Local',
              ariaLabel: 'Account menu',
              title: 'Local emulator',
              description: 'No sign-in. Nothing here connects to a real AWS account.',
              items: [{ id: 'settings', text: 'Settings', href: '/settings' }],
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
            header={{ href: '/', text: identity.displayName }}
            activeHref={pathname}
            onFollow={follow}
            items={pages.map(({ path, label }) => ({ type: 'link', text: label, href: path }))}
          />
        }
        breadcrumbs={
          <BreadcrumbGroup
            ariaLabel="Breadcrumbs"
            onFollow={follow}
            items={[
              { text: identity.displayName, href: '/' },
              { text: page?.label ?? 'Page not found', href: pathname },
            ]}
          />
        }
        notifications={<ConnectionAlert />}
        tools={
          <HelpPanel header={<h2>Connecting to an emulator</h2>}>
            <p>
              Your browser talks only to a local server, and that server talks to the emulator. Real
              AWS endpoints are always refused.
            </p>
            <h3>Start Floci</h3>
            <p>
              Run <Box variant="code">docker compose up -d</Box> in the project folder.
            </p>
            <h3>Use another address</h3>
            <p>
              Set <Box variant="code">AWS_ENDPOINT_URL</Box>. Hosts that are not loopback also need
              the <Box variant="code">--allow-endpoint</Box> flag.
            </p>
          </HelpPanel>
        }
        content={<Outlet />}
      />
      <footer id="footer">
        <Box padding={{ horizontal: 'l', vertical: 's' }} color="text-body-secondary">
          Unofficial. Not affiliated with Amazon Web Services.
        </Box>
      </footer>
    </>
  );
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
        const match = query && pages.find(({ label }) => label.toLowerCase().includes(query));
        if (!match) return;
        setValue('');
        void navigate(match.path);
      }}
      options={pages.map(({ label }) => ({ value: label }))}
      ariaLabel={`Search (${isMac ? 'Command' : 'Control'}+K)`}
      placeholder={`Search pages  [${isMac ? '⌘' : 'Ctrl+'}K]`}
      enteredTextLabel={(text) => `Search for "${text}"`}
      empty="No matches"
    />
  );
}
