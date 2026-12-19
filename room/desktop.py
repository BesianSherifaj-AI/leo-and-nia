"""Windows launcher. The controller stays available if the Chrome tab closes."""
import asyncio
import os
from pathlib import Path
import shutil
import subprocess
import time
import tkinter as tk
from tkinter import messagebox
import webbrowser

from local_duet import Models
import server


def open_room():
    for folder in ('ProgramFiles', 'ProgramFiles(x86)', 'LOCALAPPDATA'):
        exe = Path(os.environ.get(folder, '')) / 'Google/Chrome/Application/chrome.exe'
        if exe.is_file():
            subprocess.Popen([str(exe), server.ORIGIN + '/'])
            return
    if not webbrowser.open(server.ORIGIN + '/'):
        raise RuntimeError('Open ' + server.ORIGIN + ' in your browser.')


def launch(running, ensure_endpoint):
    import msvcrt
    # Explorer can inherit an older PATH than the terminal.
    if not shutil.which('lms'):
        os.environ['PATH'] = str(Path.home()/'.lmstudio/bin') + os.pathsep + os.getenv('PATH','')
    with (server.DATA.parent / 'desktop.lock').open('a+b') as lock:
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            if running(server.ORIGIN+'/', b'data-desktop="true"'):
                open_room()
            else:
                messagebox.showinfo('Leo & Nia','The controller is already open. Check the taskbar.')
            return
        if running(server.ORIGIN+'/', b'Evolution Room'):
            raise RuntimeError('Another room is already running on port 18785. Close it first.')
        asyncio.run(controller(ensure_endpoint))


async def controller(ensure_endpoint):
    root = tk.Tk()
    root.title('Leo & Nia')
    root.resizable(False,False)
    root.configure(bg='#f3f6f2', padx=22, pady=18)
    icon = server.ROOT.parent / 'LeoNia.ico'
    if icon.exists():
        root.iconbitmap(str(icon))
    tk.Label(root,text='Leo & Nia',font=('Segoe UI Semibold',19),fg='#163f37',
             bg='#f3f6f2').pack(anchor='w')
    label = tk.StringVar(value='Checking LM Studio…')
    tk.Label(root,textvariable=label,font=('Segoe UI',10),anchor='w',fg='#47655e',
             bg='#f3f6f2',width=44,height=2,wraplength=330,justify='left').pack(anchor='w')
    actions = tk.Frame(root,bg='#f3f6f2')
    actions.pack(fill='x',pady=(14,0))
    def button(title, command, color, ink):
        item = tk.Button(actions,text=title,command=command,bg=color,fg=ink,font=('Segoe UI Semibold',10),
                         relief='flat',padx=18,pady=7,cursor='hand2',state='disabled')
        item.pack(side='left',padx=(0,8))
        return item
    models = Models(server.DATA.parent)
    control = server.DesktopControl(models)
    stop = asyncio.Event()
    view = button('Open room',open_room,'#136b59','white')
    offload = button('Save & offload',stop.set,'#dce9e3','#163f37')
    root.protocol('WM_DELETE_WINDOW',stop.set)
    loop = asyncio.get_running_loop()
    def progress(text):
        loop.call_soon_threadsafe(label.set,text)
    def prepare():
        ensure_endpoint()
        if not stop.is_set():
            models.prepare(progress)
    room = None
    async def refresh():
        while True:
            root.update()
            if stop.is_set() or control.busy:
                label.set('Saving and offloading…' if room else 'Finishing setup and releasing models…')
                view.config(state='disabled')
                offload.config(state='disabled')
            await asyncio.sleep(.06)
    ui = asyncio.create_task(refresh())
    try:
        await asyncio.to_thread(prepare)
        if stop.is_set():
            return
        label.set('Opening the room…')
        room = asyncio.create_task(server.main(control))
        deadline = time.monotonic() + 60
        opened = False
        while not control.closed.is_set():
            if ui.done():
                await ui
            if room.done():
                await room
                raise RuntimeError('The room closed unexpectedly.')
            if control.busy:
                await asyncio.sleep(.1)
                continue
            if stop.is_set():
                stop.clear()
                if not control.ready.is_set():
                    return
                if await control.stop():
                    break
                if not control.frozen and messagebox.askyesno('Final save unavailable',
                        'The latest changes could not be saved. Offload using the last autosave?'):
                    if await control.stop(use_last_save=True):
                        break
            if control.error:
                root.deiconify()
                label.set(control.error)
                control.error = ''
                offload.config(state='normal')
                if not control.frozen:
                    view.config(state='normal')
            elif not opened and control.ready.is_set():
                label.set('Running locally  ·  9B dialogue  +  2B vision')
                view.config(state='normal')
                offload.config(state='normal')
                opened = True
                open_room()
                root.iconify()
            elif not opened and time.monotonic() > deadline:
                raise RuntimeError('The 3D renderer could not save its first frame within 60 seconds.')
            await asyncio.sleep(.1)
    finally:
        if room:
            if not control.closed.is_set():
                room.cancel()
            await asyncio.gather(room,return_exceptions=True)
        try:
            if models.record.exists():
                label.set('Releasing room models…')
                await asyncio.to_thread(models.release)
        finally:
            ui.cancel()
            await asyncio.gather(ui,return_exceptions=True)
            root.destroy()
