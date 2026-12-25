// Dialogs, project files and app paths for the page, through window.mve.
import type { AppPaths, Dialogs, ProjectFiles } from '../../core/ports.ts';
import type { MveApi } from '../../preload/api.ts';
import { unwrap } from './media-engine.ts';

export function createElectronDialogs(api: MveApi): Dialogs {
  return {
    openMedia: () => unwrap(api.invoke('dialog:openMedia')),
    openProject: () => unwrap(api.invoke('dialog:openProject')),
    saveProject: (name) => unwrap(api.invoke('dialog:saveProject', name)),
    exportVideo: (name, container) => unwrap(api.invoke('dialog:exportVideo', name, container)),
    exportAudio: (name, format) => unwrap(api.invoke('dialog:exportAudio', name, format)),
    confirm: (message) => unwrap(api.invoke('dialog:confirm', message)),
    chooseFolder: (title) => unwrap(api.invoke('dialog:chooseFolder', title)),
    unsavedChanges: () => unwrap(api.invoke('dialog:unsavedChanges')),
    openTaskCheck: () => unwrap(api.invoke('dialog:openTaskCheck')),
    saveTaskCheck: (name) => unwrap(api.invoke('dialog:saveTaskCheck', name)),
    openAnimation: () => unwrap(api.invoke('dialog:openAnimation')),
    openPicture: () => unwrap(api.invoke('dialog:openPicture')),
    openSound: () => unwrap(api.invoke('dialog:openSound')),
    openFrames: () => unwrap(api.invoke('dialog:openFrames')),
    openExport: () => unwrap(api.invoke('dialog:openExport')),
    openInspect: () => unwrap(api.invoke('dialog:openInspect')),
    saveAnimation: (name) => unwrap(api.invoke('dialog:saveAnimation', name)),
    exportAnimation: (name, format) => unwrap(api.invoke('dialog:exportAnimation', name, format)),
    openGraphic: () => unwrap(api.invoke('dialog:openGraphic')),
    openSvg: () => unwrap(api.invoke('dialog:openSvg')),
    openSubtitles: () => unwrap(api.invoke('dialog:openSubtitles')),
    saveSubtitles: (name) => unwrap(api.invoke('dialog:saveSubtitles', name)),
    saveGraphic: (name) => unwrap(api.invoke('dialog:saveGraphic', name)),
    exportGraphic: (name, format) => unwrap(api.invoke('dialog:exportGraphic', name, format)),
  };
}

export function createElectronProjectFiles(api: MveApi): ProjectFiles {
  return {
    read: (path) => unwrap(api.invoke('project:read', path)),
    write: async (path, text) => void (await unwrap(api.invoke('project:write', path, text))),
    remove: async (path) => void (await unwrap(api.invoke('project:remove', path))),
    copy: async (from, to) => void (await unwrap(api.invoke('project:copy', from, to))),
    saveImage: (name, png) => unwrap(api.invoke('project:saveImage', name, png)),
    saveSound: (name, wav) => unwrap(api.invoke('project:saveSound', name, wav)),
    writeBytes: async (path, bytes) =>
      void (await unwrap(api.invoke('project:writeBytes', path, bytes))),
    readBytes: (path) => unwrap(api.invoke('project:readBytes', path)),
  };
}

export const getAppPaths = (api: MveApi): Promise<AppPaths> => unwrap(api.invoke('app:paths'));

/** Help ▸ About OneEditor: the main process opens the website in the browser. */
export const openWebsite = (api: MveApi) => (): Promise<void> =>
  unwrap(api.invoke('app:website')).then(() => {});
