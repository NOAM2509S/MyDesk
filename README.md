<div align="center">

<img src="logo-1024.png" width="88" alt="">

# MyDesk

**Taskbar groups, a Mac-style dock and quick search for Windows 11.**

Group your taskbar icons into folders, swap the taskbar for a dock like on a Mac, and open any app with a shortcut. Free and open source.

[Website](https://noam2509s.github.io/MyDesk/) · [Download](https://github.com/NOAM2509S/MyDesk/releases/latest)

[![Latest release](https://img.shields.io/github/v/release/NOAM2509S/MyDesk?style=flat-square&label=release&color=0078d4)](https://github.com/NOAM2509S/MyDesk/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/NOAM2509S/MyDesk/total?style=flat-square&color=0078d4)](https://github.com/NOAM2509S/MyDesk/releases)
[![Windows 11](https://img.shields.io/badge/Windows-11-0078d4?style=flat-square)](#install)
[![MIT license](https://img.shields.io/github/license/NOAM2509S/MyDesk?style=flat-square&color=555)](LICENSE)

<img src="docs/dock.png" width="900" alt="The MyDesk dock in place of the Windows taskbar">

**[Download the latest version](https://github.com/NOAM2509S/MyDesk/releases/latest)**

</div>

---

## Groups

A group is one taskbar button that opens a small window with whatever you put in it - apps, games, files, folders and websites. Twenty icons at the bottom of the screen become a few tidy buttons like *Games*, *Work* and *Tools*.

<p align="center"><img src="docs/popup.png" width="720" alt="A group opened from the taskbar"></p>

- Make one from scratch, from the apps already on your taskbar, or from a suggestion (Games, Browsers, Chat...) based on what is installed.
- Drag files and shortcuts in from File Explorer, add separators and headings, sort by name or by what you use most.
- Open things with the mouse or the keyboard: `1`-`9`, arrow keys, or just start typing to search.
- Right-click an item to run it as administrator, open its folder or copy its path.

<p align="center"><img src="docs/manager.png" width="720" alt="Setting up a group in MyDesk"></p>

## Extras

All of these are **off** until you turn them on, and the Extras page has a search box so you can find them.

| | |
|---|---|
| **Dock** | Your taskbar apps in a bar at the edge of the screen, in the same order. A dot under open apps, a line under the one you are using. Click to bring an app to the front, click again to minimize it, right-click for more. It can **replace the Windows taskbar** (Start button, clock and Wi-Fi included), runs on every screen and steps aside when a game goes fullscreen. |
| **Quick search** | `Alt + Space`, type, `Enter`. Apps, groups and everything in them. Type `12*7` for a quick sum, or a web address to open it. |
| **Desktop groups** | Your groups as boxes right on the desktop. |
| **Hot corners** | Push the mouse into a corner to show the desktop, open search or a group, lock the PC and more. |
| **Groups menu** | All your groups in one menu - middle-click the empty desktop or use a shortcut. |
| **Quick note** | A scratch pad on `Ctrl + Win + N` that saves as you type. |
| **Color picker** | Point at anything, press `Ctrl + Win + P`, and the color is copied as HEX. |
| **Window tools** | Keep a window on top (`Ctrl + Win + T`), center it (`Ctrl + Win + C`) or make it see-through (`Ctrl + Win + O`). |
| **Keep awake** | Stops the PC from sleeping during downloads, renders or long calls. |

Every shortcut can be changed.

<table>
<tr>
<td width="50%"><img src="docs/search.png" alt="Quick search"><p align="center"><sub>Quick search</sub></p></td>
<td width="50%"><img src="docs/extras.png" alt="The Extras page"><p align="center"><sub>The Extras page</sub></p></td>
</tr>
</table>

## Make it yours

Popup style (Liquid Glass, Frosted, Mica or Solid), light, dark or accent theme, size, corner shape, highlight color, open animation and speed - all in Settings. A short tour on first start shows you around.

## Install

1. Download `MyDesk_x.x.x_x64-setup.exe` from [Releases](https://github.com/NOAM2509S/MyDesk/releases/latest) and run it.
2. Windows may say *"Windows protected your PC"*, because the installer is not code-signed. Click **More info**, then **Run anyway**.
3. To put a group on the taskbar, open it in MyDesk and click **Pin to taskbar**. In the File Explorer window that opens, right-click the shortcut and choose **Pin to taskbar**. Windows does not let apps pin themselves, so this is a one-time step per group.

MyDesk updates itself: when a new version is out it asks once, and installs in a few seconds.

## Good to know

**The taskbar always comes back.** If the dock is replacing the taskbar and MyDesk closes or crashes, a tiny helper puts the taskbar back right away. Uninstalling MyDesk does the same.

**Nothing is sent anywhere.** MyDesk only reads the public release list on this page to look for updates, and that can be turned off in Settings.

**Uninstall** from *Settings > Apps > Installed apps*, like any other app.

## Build from source

You need [Rust](https://rustup.rs), [Node.js](https://nodejs.org) and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for Windows.

```
npm install -g @tauri-apps/cli
cd src-tauri
tauri build
```

The installer is written to `src-tauri/target/release/bundle/nsis/`.

Built with [Tauri 2](https://tauri.app), Rust and the Windows API. The windows are plain HTML, CSS and JavaScript - no frameworks.

## License

[MIT](LICENSE) - free to use, change and share, as long as the copyright notice stays.

<div align="center"><sub>Made by <b>NOAM2509_S</b></sub></div>
