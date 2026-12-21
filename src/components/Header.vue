<template lang="pug">
//- Navigation entries are defined once and rendered twice: in the desktop
//- sidebar, and in the phone drawer below the lg breakpoint.
mixin navMain
  b-nav-item(to="/home")
    icon(name="sun")
    span {{ $t('nav.today') }}
  b-nav-item(to="/tickets")
    icon(name="tasks")
    span {{ $t('nav.tickets') }}

  b-nav-item(to="/timeline")
    icon(name="stream")
    span {{ $t('nav.timeline') }}

  b-nav-item(v-if="activityViews === null" disabled)
    icon(name="calendar-day")
    span {{ $t('nav.loading') }}
  b-nav-item(v-else-if="activityViews.length === 0" disabled :title="$t('nav.noActivityReports')")
    icon(name="calendar-day")
    span {{ $t('nav.activity') }}
  // A single device needs no device name; several are told apart by theirs.
  b-nav-item(v-else v-for="view in activityViews" :key="view.name" :to="view.pathUrl")
    icon(:name="activityViews.length === 1 ? 'calendar-day' : view.icon")
    span {{ activityViews.length === 1 ? $t('nav.activity') : view.name }}
  // Combined view of every device (incl. synced and mobile ones)
  b-nav-item(v-if="activityViews && activityViews.length > 1" :to="allDevicesPathUrl" data-testid="nav-all-devices")
    icon(name="layer-group")
    span {{ $t('activity.allDevices') }}

  b-nav-item(to="/reports")
    icon(name="chart-bar")
    span {{ $t('nav.reports') }}

//- Specialist tools stay one level down so the everyday pages are easy to find.
mixin navMore(id)
  li.nav-item
    button.nav-link.aw-nav-more(
      type="button"
      :aria-expanded="moreOpen ? 'true' : 'false'"
      aria-controls=id
      data-testid="nav-more"
      @click="moreOpen = !moreOpen"
    )
      icon(name="tools")
      span {{ $t('common.more') }}
      icon.aw-nav-more__chevron(name="chevron-right" scale="0.7" :class="{ 'is-open': moreOpen }")
  ul.aw-nav-group(id=id v-show="moreOpen")
    b-nav-item(to="/search")
      icon(name="search")
      span {{ $t('nav.search') }}
    b-nav-item(to="/category-builder" data-testid="nav-category-builder")
      icon(name="tags")
      span {{ $t('nav.categoryBuilder') }}
    b-nav-item(to="/stopwatch")
      icon(name="stopwatch")
      span {{ $t('nav.stopwatch') }}
    b-nav-item(to="/work-report")
      icon(name="briefcase")
      span {{ $t('nav.workReport') }}
    b-nav-item(to="/billing")
      icon(name="dollar-sign")
      span {{ $t('ui.header.billableHours') }}
    b-nav-item(to="/buckets")
      icon(name="database")
      span {{ $t('nav.rawData') }}
    b-nav-item(to="/query")
      icon(name="code")
      span {{ $t('nav.query') }}
    template(v-if="devmode")
      b-nav-item(to="/analysis/activity")
        icon(name="robot")
        span {{ $t('nav.aiSummary') }}
      b-nav-item(to="/trends")
        icon(name="chart-line")
        span {{ $t('nav.trends') }}
      b-nav-item(to="/report")
        icon(name="chart-pie")
        span {{ $t('nav.report') }}
      b-nav-item(to="/alerts")
        icon(name="flag-checkered")
        span {{ $t('nav.alerts') }}
      b-nav-item(to="/timespiral")
        icon(name="history")
        span {{ $t('nav.timespiral') }}
      b-nav-item(to="/graph")
        icon(name="project-diagram")
        span {{ $t('nav.graph') }}

mixin navEnd
  b-nav-item(to="/settings")
    icon(name="cog")
    span {{ $t('nav.settings') }}
  b-nav-item(to="/about")
    icon(name="question-circle")
    span {{ $t('nav.about') }}

//- Actions only the Android app can perform. Rendered only after the app's
//- native bridge reports them, so browsers never show entries they can't run.
mixin navNative(prefix)
  b-nav-item(
    v-for="action in nativeMenuActions"
    :key="action.id"
    href="#"
    @click.prevent="runNativeAction(action.id)"
    :data-testid=`'${prefix}-native-' + action.id`
  )
    icon(:name="action.icon")
    span {{ $t(action.label) }}

mixin brand
  img(src="/logo.png" alt="")
  span {{ $t('app.name') }}
  b-badge.ml-2(v-if="researchEdition" variant="info" data-testid="research-edition-badge") {{ $t('app.researchEdition') }}

header.aw-header
  // Phone/tablet: a bar with the drawer toggle
  b-navbar.aw-navbar.d-lg-none(fixed="top")
    b-navbar-brand.aw-brand(to="/")
      +brand
    // The bell sits beside the drawer toggle, not inside the drawer
    notice-bell.ml-auto
    // Opens the drawer (b-sidebar listens to the same toggle event as b-collapse)
    b-navbar-toggle.d-block(target="nav-drawer" data-testid="nav-drawer-toggle")

  // Desktop: always-visible sidebar. Phones use the drawer.
  nav#nav-collapse.aw-sidebar.d-none.d-lg-flex(:aria-label="$t('nav.main')")
    div.aw-sidebar__top
      b-navbar-brand.aw-brand(to="/")
        +brand
      notice-bell.ml-auto
    aw-running-timer.aw-sidebar__timer
    ul.aw-nav
      +navMain
      +navMore('nav-more-sidebar')
    ul.aw-nav.aw-nav--end
      li.aw-nav-native(v-if="nativeMenuActions.length" data-testid="navbar-native-menu")
        ul.aw-nav
          +navNative('navbar')
      +navEnd

  // Phone/tablet: modal side drawer. Closes on route change, Escape and
  // backdrop tap; traps focus while open and returns it to the toggle.
  b-sidebar#nav-drawer.aw-nav-drawer(
    v-model="drawerOpen"
    :title="$t('app.name')"
    backdrop
    lazy
    shadow
    width="min(85vw, 320px)"
    data-testid="nav-drawer"
  )
    div.px-3
      aw-running-timer.mb-3
      ul.aw-nav
        +navMain
        +navMore('nav-more-drawer')
        +navEnd
        +navNative('nav')
</template>

<script lang="ts">
// only import the icons you use to reduce bundle size
import 'vue-awesome/icons/sun';
import 'vue-awesome/icons/chevron-right';
import 'vue-awesome/icons/question-circle';
import 'vue-awesome/icons/calendar-day';
import 'vue-awesome/icons/briefcase';
import 'vue-awesome/icons/dollar-sign';
import 'vue-awesome/icons/stream';
import 'vue-awesome/icons/database';
import 'vue-awesome/icons/search';
import 'vue-awesome/icons/code';
import 'vue-awesome/icons/tags';
import 'vue-awesome/icons/chart-line';
import 'vue-awesome/icons/chart-pie';
import 'vue-awesome/icons/flag-checkered';
import 'vue-awesome/icons/stopwatch';
import 'vue-awesome/icons/chart-bar';
import 'vue-awesome/icons/tasks';
import 'vue-awesome/icons/robot';
import 'vue-awesome/icons/cog';
import 'vue-awesome/icons/tools';
import 'vue-awesome/icons/history';
import 'vue-awesome/icons/project-diagram';
import 'vue-awesome/icons/mobile';
import 'vue-awesome/icons/desktop';
import 'vue-awesome/icons/layer-group';
import 'vue-awesome/icons/sync';
import 'vue-awesome/icons/key';
import 'vue-awesome/icons/external-link-alt';

import _ from 'lodash';

import { mapState } from 'pinia';
import { useSettingsStore } from '~/stores/settings';
import { useBucketsStore } from '~/stores/buckets';
import { IBucket } from '~/util/interfaces';
import { ALL_DEVICES, formatHostParam } from '~/util/multidevice';
import { connectNativeBridge, NATIVE_MENU_ACTIONS, NativeBridge } from '~/util/nativeBridge';

// Pages listed under "More". Opening one directly must reveal where it lives.
const MORE_PATHS = [
  '/search',
  '/category-builder',
  '/work-report',
  '/billing',
  '/stopwatch',
  '/buckets',
  '/query',
  '/analysis',
  '/trends',
  '/report',
  '/alerts',
  '/timespiral',
  '/graph',
];

export default {
  name: 'Header',
  data() {
    return {
      activityViews: null,
      researchEdition: typeof AW_RESEARCH_EDITION !== 'undefined' && AW_RESEARCH_EDITION,
      allDevicesPathUrl: `/activity/${ALL_DEVICES}`,
      drawerOpen: false,
      moreOpen: false,
      desktopQuery: null,
      nativeBridge: null as NativeBridge | null,
      nativeActions: [] as string[],
    };
  },
  computed: {
    ...mapState(useSettingsStore, ['devmode']),
    nativeMenuActions() {
      return NATIVE_MENU_ACTIONS.filter(a => this.nativeActions.includes(a.id));
    },
  },
  watch: {
    '$route.path': {
      immediate: true,
      handler(path?: string) {
        if (MORE_PATHS.some(p => path === p || path?.startsWith(p + '/'))) this.moreOpen = true;
      },
    },
    drawerOpen(isOpen: boolean) {
      // Lets Android Back dismiss the drawer before leaving the page.
      this.nativeBridge?.reportMenu(isOpen);
    },
  },
  created() {
    this.nativeBridge = connectNativeBridge({
      onCapabilities: (actions: string[]) => {
        this.nativeActions = actions;
      },
      onCloseMenu: () => {
        this.drawerOpen = false;
      },
    });
  },
  mounted: async function () {
    // The drawer only exists below the lg breakpoint: close it (and its backdrop)
    // when the viewport grows to desktop width.
    if (typeof window !== 'undefined' && window.matchMedia) {
      this.desktopQuery = window.matchMedia('(min-width: 992px)');
      // Safari < 14 and old WebViews only have the legacy addListener API.
      if (typeof this.desktopQuery.addEventListener === 'function') {
        this.desktopQuery.addEventListener('change', this.onDesktopQueryChange);
      } else if (typeof this.desktopQuery.addListener === 'function') {
        this.desktopQuery.addListener(this.onDesktopQueryChange);
      }
    }

    const bucketStore = useBucketsStore();
    await bucketStore.ensureLoaded();
    const buckets: IBucket[] = bucketStore.buckets;
    const types_by_host = {};

    const activityViews = [];

    _.each(buckets, v => {
      types_by_host[v.hostname] = types_by_host[v.hostname] || {};
      types_by_host[v.hostname].afk ||= v.type == 'afkstatus';
      types_by_host[v.hostname].window ||= v.type == 'currentwindow';
      types_by_host[v.hostname].android ||= v.type == 'currentwindow' && v.id.includes('android');
    });

    _.each(types_by_host, (types, hostname) => {
      if (types['android']) {
        activityViews.push({
          name: `${hostname} (Android)`,
          hostname: hostname,
          type: 'android',
          pathUrl: `/activity/${formatHostParam([hostname])}`,
          icon: 'mobile',
        });
      } else if (hostname != 'unknown') {
        activityViews.push({
          name: hostname,
          hostname: hostname,
          type: 'default',
          pathUrl: `/activity/${formatHostParam([hostname])}`,
          icon: 'desktop',
        });
      }
    });

    this.activityViews = activityViews;
  },
  beforeDestroy() {
    this.nativeBridge?.disconnect();
    if (this.desktopQuery) {
      if (typeof this.desktopQuery.removeEventListener === 'function') {
        this.desktopQuery.removeEventListener('change', this.onDesktopQueryChange);
      } else if (typeof this.desktopQuery.removeListener === 'function') {
        this.desktopQuery.removeListener(this.onDesktopQueryChange);
      }
    }
  },
  methods: {
    runNativeAction(id: string) {
      this.drawerOpen = false;
      this.nativeBridge?.runAction(id);
    },
    onDesktopQueryChange(e: MediaQueryListEvent) {
      if (e.matches) {
        this.drawerOpen = false;
      }
    },
  },
};
</script>

<style lang="scss" scoped>
.aw-navbar {
  background-color: var(--aw-sidebar);
  border-bottom: 1px solid var(--aw-line);
  height: var(--aw-navbar-height);
}

.aw-sidebar {
  background-color: var(--aw-sidebar);
  border-inline-end: 1px solid var(--aw-line);
  bottom: 0;
  flex-direction: column;
  inset-inline-start: 0;
  overflow-y: auto;
  padding: 0.75rem;
  position: fixed;
  top: 0;
  width: var(--aw-sidebar-width);
  z-index: 1030; // Bootstrap's $zindex-fixed: under modals and popovers
}

.aw-sidebar__top {
  align-items: center;
  display: flex;
}

.aw-sidebar__timer {
  margin: 0.5rem 0 1rem;
}

.aw-brand {
  align-items: center;
  color: var(--aw-text);
  display: flex;
  font-size: 1rem;
  font-weight: 600;
  letter-spacing: -0.01em;
  margin: 0;
  padding: 0.25rem 0.5rem;

  img {
    height: 1.4rem;
    margin-inline-end: 0.55rem;
  }
}

.aw-nav,
.aw-nav-group {
  list-style: none;
  margin: 0;
  padding: 0;
}

.aw-nav--end {
  margin-top: auto;
  padding-top: 1rem;
}

.aw-nav-group {
  padding-inline-start: 0.9rem;
}

.aw-header ::v-deep .nav-link {
  align-items: center;
  border-radius: var(--aw-radius-sm);
  color: var(--aw-text);
  display: flex;
  font-size: 0.925rem;
  padding: 0.42rem 0.6rem;

  > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  > .fa-icon:first-child {
    color: var(--aw-text-muted);
    flex: none;
    margin: 0;
    margin-inline-end: 0.65rem;
    width: 1.1rem;
  }

  &:hover {
    background-color: var(--aw-fill);
  }

  &:active {
    background-color: var(--aw-fill-strong);
  }

  &:focus-visible {
    box-shadow: inset 0 0 0 2px var(--aw-accent);
    outline: 0;
  }

  &.router-link-active {
    background-color: var(--aw-accent-soft);
    font-weight: 600;

    > .fa-icon:first-child {
      color: var(--aw-accent);
    }
  }

  &.disabled {
    color: var(--aw-text-muted);
  }
}

.aw-nav-more {
  background: none;
  border: 0;
  text-align: start;
  width: 100%;
}

.aw-nav-more__chevron {
  color: var(--aw-text-muted);
  margin-inline-start: auto;
  transition: transform 220ms var(--aw-ease);

  &.is-open {
    transform: rotate(90deg);
  }
}

.aw-nav-drawer ::v-deep {
  .b-sidebar {
    background-color: var(--aw-sidebar) !important;
    color: var(--aw-text) !important;
  }

  // Finger-sized rows
  .nav-link {
    min-height: 46px;
  }
}
</style>
