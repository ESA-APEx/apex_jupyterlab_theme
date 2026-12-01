import {
  JupyterFrontEnd,
  JupyterFrontEndPlugin
} from '@jupyterlab/application';
import { ICommandPalette, IThemeManager } from '@jupyterlab/apputils';
import { PageConfig } from '@jupyterlab/coreutils';
import { ISettingRegistry } from '@jupyterlab/settingregistry';

import {
  BrandingManager,
  normalizeBrandingUrl,
  parseBooleanOption,
  resolveBrandingUrl
} from './branding';

const PLUGIN_ID = 'apex-jupyterlab-theme:plugin';

/** Name under which the theme is registered (and stored in user settings). */
const THEME_NAME = 'APEx';

/** Path of the theme stylesheet, relative to the JupyterLab themes URL. */
const THEME_STYLE = 'apex-jupyterlab-theme/index.css';

/**
 * PageConfig options read by the theme. Deployments set them through a
 * `labconfig/page_config.json` file in any Jupyter config directory, e.g.
 *
 *     { "apexBrandingCssUrl": "https://…/demo.css" }
 */
const PageConfigOption = {
  /** URL of the branding stylesheet with `--apex-*` variables. */
  brandingCssUrl: 'apexBrandingCssUrl',
  /** Switch users to the APEx theme on their first start (default: true). */
  autoApply: 'apexThemeAutoApply'
} as const;

namespace CommandIDs {
  export const reloadBranding = 'apex-theme:reload-branding';
}

const plugin: JupyterFrontEndPlugin<void> = {
  id: PLUGIN_ID,
  description:
    'APEx JupyterLab theme with branding loaded at runtime from a configurable CSS URL.',
  autoStart: true,
  requires: [IThemeManager],
  optional: [ISettingRegistry, ICommandPalette],
  activate: async (
    app: JupyterFrontEnd,
    themeManager: IThemeManager,
    settingRegistry: ISettingRegistry | null,
    palette: ICommandPalette | null
  ) => {
    const branding = new BrandingManager();
    const deploymentUrl = PageConfig.getOption(PageConfigOption.brandingCssUrl);
    let settings: ISettingRegistry.ISettings | null = null;

    const effectiveUrl = (): string | null =>
      normalizeBrandingUrl(
        resolveBrandingUrl(
          settings?.get('brandingCssUrl').composite as string | undefined,
          deploymentUrl
        ),
        document.baseURI
      );

    const isActive = () => themeManager.theme === THEME_NAME;

    themeManager.register({
      name: THEME_NAME,
      displayName: 'APEx',
      isLight: true,
      themeScrollbars: true,
      load: async () => {
        await themeManager.loadCSS(THEME_STYLE);
        const url = effectiveUrl();
        const applied = branding.apply(url);
        // With a cached copy the branding is already visible: refresh it in
        // the background instead of holding the splash screen on the network.
        if (!branding.hasCached(url)) {
          await applied;
        }
      },
      unload: async () => {
        branding.remove();
      }
    });

    app.commands.addCommand(CommandIDs.reloadBranding, {
      label: 'Reload APEx Branding',
      caption: 'Fetch the configured APEx branding stylesheet again',
      isEnabled: isActive,
      execute: () => branding.apply(effectiveUrl())
    });
    palette?.addItem({
      command: CommandIDs.reloadBranding,
      category: 'Theme'
    });

    if (!settingRegistry) {
      return;
    }

    try {
      settings = await settingRegistry.load(PLUGIN_ID);
    } catch (reason) {
      console.error(
        `[apex-jupyterlab-theme] Failed to load settings for ${PLUGIN_ID}.`,
        reason
      );
      return;
    }

    let lastUrl = effectiveUrl();
    settings.changed.connect(() => {
      const url = effectiveUrl();
      if (url !== lastUrl) {
        lastUrl = url;
        if (isActive()) {
          void branding.apply(url);
        }
      }
    });
    // The theme may have been loaded before the user setting was available.
    if (isActive() && branding.appliedUrl !== lastUrl) {
      void branding.apply(lastUrl);
    }

    // Make APEx the default theme once per user, without locking them in.
    const autoApply = parseBooleanOption(
      PageConfig.getOption(PageConfigOption.autoApply),
      true
    );
    if (autoApply && !(settings.get('autoApplied').composite as boolean)) {
      const userSettings = settings;
      // Not awaited: `app.restored` only resolves after all plugins (this
      // one included) finished activating.
      void app.restored
        .then(async () => {
          if (!isActive()) {
            await themeManager.setTheme(THEME_NAME);
          }
          await userSettings.set('autoApplied', true);
        })
        .catch(reason =>
          console.error(
            '[apex-jupyterlab-theme] Could not apply the APEx theme.',
            reason
          )
        );
    }
  }
};

export default plugin;
