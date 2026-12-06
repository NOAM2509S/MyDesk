<p align="center"><img src="logo-1024.png" width="96" alt="MyDesk"></p>

<h1 align="center">MyDesk</h1>

<p align="center">Taskbar groups, a Mac-style dock and quick search for Windows 11.</p>

---

## What it does

**Groups on the taskbar.** A group is one taskbar button that opens a small window with whatever you put in it: apps, games, files, folders and websites. Twenty icons become a few tidy buttons like Games, Work and Tools.

**Extras.** Everything below is off until you turn it on.

- **Dock** - a bar at the edge of the screen with your taskbar apps, in the same order. Open apps get a dot, the app in front gets a line, a click brings an app to the front and a second click minimizes it. Right-click for more. It can replace the Windows taskbar completely (Start button, clock and Wi-Fi included), works on every screen and hides when a game goes fullscreen.
- **Quick search** - press `Alt + Space`, type, press Enter. Finds apps, groups and the things in them, does sums and opens websites.
- **Groups on the desktop** - your groups as boxes on the desktop.
- **Hot corners** - push the mouse into a corner to show the desktop, open a group, lock the PC and more.
- **Groups menu** - all your groups in one menu, from a middle click on the desktop or a shortcut.
- **Quick note** - a scratch pad on a shortcut that saves as you type.
- **Color picker** - the color under the mouse, copied as HEX.
- **Window tools** - keep a window on top, center it, or make it see-through.
- **Keep awake** - stop the PC from going to sleep.

**Your look.** Liquid Glass, Frosted, Mica or Solid popups, light and dark themes, accent colors, sizes and animations.

## Install

Download `MyDesk_x.x.x_x64-setup.exe` from [Releases](../../releases) and run it.

The installer is not code-signed, so Windows may show "Windows protected your PC". Click **More info**, then **Run anyway**.

To pin a group: open it in MyDesk, click **Pin to taskbar**, then right-click the shortcut that File Explorer shows and choose **Pin to taskbar**. Windows does not let apps pin themselves, so this is a one-time step per group.

## Build from source

You need [Rust](https://rustup.rs), [Node.js](https://nodejs.org) and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for Windows.

```
npm install -g @tauri-apps/cli
cd src-tauri
tauri build
```

The installer ends up in `src-tauri/target/release/bundle/nsis/`.

## Made with

[Tauri 2](https://tauri.app) and Rust with the Windows API, plain HTML, CSS and JavaScript for the windows. No frameworks, no tracking, nothing sent anywhere.

## Credits

Made by **NOAM2509_S**. Released under the [MIT License](LICENSE).
