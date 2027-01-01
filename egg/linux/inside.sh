#!/bin/bash
# Runs inside the separate WSL distribution "LeoNia" and builds two real Arch Linux computers.
# Each one is a systemd-nspawn machine with its own users, network address and disk. A frozen base is
# shared read-only, so two complete systems need the space of one. Nothing of Windows is mounted here.
#   inside.sh tools      programs of the outer system
#   inside.sh base       the frozen Arch base, only official packages
#   inside.sh dress      desktop, browser rules and helper programs of the base
#   inside.sh pc leo     disk, user and first freeze point of one computer
set -e
EGG=/var/lib/egg; B=$EGG/base; SHIFT=1000000; SIZE=${EGG_DISK:-80G}
export LC_ALL=C.UTF-8
mkdir -p $EGG/log $EGG/pc $EGG/shared
PACKAGES="base sudo nano vim git base-devel python python-pip python-numpy python-pillow python-websockets nodejs npm tmux htop wget curl openssh unzip zip rsync man-db less which
 ngspice openscad kicad kicad-library freecad
 xfwm4 xfce4-panel xfdesktop xfce4-settings xfce4-terminal thunar mousepad ristretto xdotool wmctrl xorg-xrandr xorg-xset xorg-xauth xterm xdg-utils xdg-user-dirs
 mesa dbus noto-fonts ttf-dejavu ttf-liberation papirus-icon-theme chromium blender gimp ffmpeg imagemagick luanti openttd openttd-opengfx teeworlds gnuchess xboard"

tools() {
  cat > /etc/pacman.d/mirrorlist <<'E'
Server = https://geo.mirror.pkgbuild.com/$repo/os/$arch
Server = https://ftp.halifax.rwth-aachen.de/archlinux/$repo/os/$arch
Server = https://archlinux.mirror.garr.it/archlinux/$repo/os/$arch
Server = https://mirror.rackspace.com/archlinux/$repo/os/$arch
E
  [ -d /etc/pacman.d/gnupg/private-keys-v1.d ] || pacman-key --init
  pacman-key --populate archlinux
  sed -i 's/^#*ParallelDownloads.*/ParallelDownloads = 10/' /etc/pacman.conf
  # This system shares its network card with every other WSL system, so nothing here may manage it.
  systemctl mask systemd-networkd.service systemd-networkd.socket systemd-networkd-wait-online.service systemd-resolved.service
  for _ in 1 2 3 4; do pacman -Syu --noconfirm --needed arch-install-scripts nftables slirp4netns xorg-server-xvfb python-xlib xdotool wmctrl python-pillow iproute2 dnsmasq e2fsprogs && break; done
  systemctl disable --now dnsmasq nftables 2>/dev/null || true
  id eggx >/dev/null 2>&1 || useradd -r -s /usr/bin/nologin eggx
}

base() {
  mkdir -p $B
  for _ in 1 2 3 4; do pacstrap -c -K $B --needed $PACKAGES && { touch $EGG/base.done; return; }; done
  return 1
}

# Every file of the base belongs to the machine's own user numbers, so root inside is nobody outside.
# New files come from root of the outer system. This gives them to the machines too, the others stay as they are.
shift_ids() {
  python3 - "$1" "$2" <<'E'
import os, sys
top, by = sys.argv[1], int(sys.argv[2]); seen = set(); n = 0
def one(p):
    global n
    s = os.lstat(p)
    if (s.st_dev, s.st_ino) in seen: return
    if s.st_nlink > 1: seen.add((s.st_dev, s.st_ino))
    if s.st_uid >= by: return
    caps = None
    try: caps = os.getxattr(p, "security.capability", follow_symlinks=False)
    except OSError: pass
    os.lchown(p, s.st_uid + by, s.st_gid + by)
    if not os.path.islink(p): os.chmod(p, s.st_mode & 0o7777)
    if caps:
        try: os.setxattr(p, "security.capability", caps, follow_symlinks=False)
        except OSError: pass
    n += 1
one(top)
for d, ds, fs in os.walk(top):
    for f in ds + fs: one(os.path.join(d, f))
print("owners changed:", n)
E
}

dress() {
  [ -e $EGG/base.done ]
  local D="$(dirname "$(readlink -f "$0")")"
  install -m755 $D/desktop.sh $B/usr/local/bin/egg-desktop
  install -m755 $D/web.py $B/usr/local/bin/egg-web
  install -m755 $D/indicator.py $B/usr/local/bin/indicator.py
  install -m755 $D/tools.sh $B/usr/local/bin/egg-tools
  mkdir -p $B/usr/local/share/egg/examples
  install -m644 $D/examples/part.py $B/usr/local/share/egg/examples/part.py
  echo 'en_US.UTF-8 UTF-8' > $B/etc/locale.gen; echo 'LANG=en_US.UTF-8' > $B/etc/locale.conf
  arch-chroot $B locale-gen >/dev/null
  # The work of a very first boot is done here once, so a fresh computer starts as fast as an old one.
  arch-chroot $B sh -c 'systemd-hwdb update; journalctl --update-catalog >/dev/null; ldconfig; systemd-sysusers; touch /etc/.updated /var/.updated' >/dev/null 2>&1 || true
  printf 'nameserver 10.77.0.1\n' > $B/etc/resolv.conf
  printf '127.0.0.1 localhost\n10.77.0.2 leo.lan leo\n10.77.0.3 nia.lan nia\n' > $B/etc/hosts
  cp /etc/pacman.d/mirrorlist $B/etc/pacman.d/mirrorlist
  sed -i 's/^#*ParallelDownloads.*/ParallelDownloads = 6/; s/^#Color/Color/' $B/etc/pacman.conf
  echo 'leo, nia, %wheel ALL=(ALL:ALL) NOPASSWD: ALL' > $B/etc/sudoers.d/egg; chmod 440 $B/etc/sudoers.d/egg
  # The screen belongs to the outer system. Its socket must survive the start of the machine.
  ln -sf /dev/null $B/etc/tmpfiles.d/x11.conf
  for u in systemd-networkd.service systemd-networkd.socket systemd-networkd-wait-online.service systemd-resolved.service systemd-timesyncd.service tmp.mount \
           systemd-firstboot.service systemd-hwdb-update.service systemd-journal-catalog-update.service ldconfig.service systemd-network-generator.service systemd-machine-id-commit.service console-getty.service systemd-homed.service systemd-userdbd.socket; do ln -sf /dev/null $B/etc/systemd/system/$u; done
  cat > $B/etc/systemd/system/egg-desktop.service <<'E'
[Unit]
Description=Desktop of this computer
After=systemd-user-sessions.service dbus.service
[Service]
EnvironmentFile=/etc/egg-user
ExecStart=/usr/bin/su --login ${EGG_USER} -c /usr/local/bin/egg-desktop
Restart=always
RestartSec=2
[Install]
WantedBy=multi-user.target
E
  mkdir -p $B/etc/systemd/system/multi-user.target.wants
  ln -sf /etc/systemd/system/egg-desktop.service $B/etc/systemd/system/multi-user.target.wants/egg-desktop.service
  ln -sf /usr/lib/systemd/system/sshd.service $B/etc/systemd/system/multi-user.target.wants/sshd.service
  ln -sf /usr/lib/systemd/system/multi-user.target $B/etc/systemd/system/default.target
  mkdir -p $B/etc/systemd/journald.conf.d; printf '[Journal]\nStorage=volatile\nRuntimeMaxUse=16M\n' > $B/etc/systemd/journald.conf.d/egg.conf
  mkdir -p $B/etc/skel/.config/xfce4/terminal; printf '[Configuration]\nFontName=DejaVu Sans Mono 11\nMiscMenubarDefault=FALSE\nScrollingBar=TERMINAL_SCROLLBAR_NONE\nColorBackground=#10191d\nColorForeground=#e8e2d4\nMiscConfirmClose=FALSE\n' > $B/etc/skel/.config/xfce4/terminal/terminalrc
  mkdir -p $B/etc/chromium/policies/managed
  cat > $B/etc/chromium/policies/managed/egg.json <<'E'
{"DefaultBrowserSettingEnabled": false, "MetricsReportingEnabled": false, "PasswordManagerEnabled": false, "AutofillCreditCardEnabled": false, "AutofillAddressEnabled": false,
 "BrowserSignin": 0, "SyncDisabled": true, "PromotionalTabsEnabled": false, "DownloadDirectory": "/drive/downloads", "PromptForDownloadLocation": false, "DefaultGeolocationSetting": 2,
 "DefaultNotificationsSetting": 2, "AudioCaptureAllowed": false, "VideoCaptureAllowed": false, "HardwareAccelerationModeEnabled": false, "BackgroundModeEnabled": false,
 "HomepageLocation": "file:///usr/local/share/egg/start.html", "RestoreOnStartup": 4, "RestoreOnStartupURLs": ["file:///usr/local/share/egg/start.html"]}
E
  printf '[org.xfce.mousepad.preferences.file]\nsession-restore="never"\n' > $B/usr/share/glib-2.0/schemas/90_egg.gschema.override
  arch-chroot $B glib-compile-schemas /usr/share/glib-2.0/schemas
  mkdir -p $B/usr/local/share/egg/indicator-kicad
  install -m644 $D/led.cir $B/usr/local/share/egg/led.cir
  install -m644 $D/indicator-kicad/indicator.kicad_{pro,sch} $B/usr/local/share/egg/indicator-kicad/
  install -m755 $D/indicator-kicad/check.sh $B/usr/local/share/egg/indicator-kicad/
  cat > $B/usr/local/share/egg/start.html <<'E'
<!doctype html><meta charset=utf-8><title>Start</title><style>body{margin:0;height:100vh;display:grid;place-content:center;background:#17313a;color:#f3eddf;font:20px/1.6 "Noto Sans",sans-serif;text-align:center}
input{width:520px;padding:14px 18px;border:0;border-radius:12px;font:inherit}a{color:#f4b942;margin:0 12px}</style><h1>Your own computer</h1>
<form action="https://duckduckgo.com/"><input name=q autofocus placeholder="Search the internet"><input type=hidden name=kp value=1></form><p><a href="file:///drive/">My drive</a><a href="https://wiki.archlinux.org/">Arch Wiki</a><a href="https://docs.blender.org/api/current/">Blender Python</a><a href="https://threejs.org/docs/">three.js</a></p>
E
  mkdir -p $B/drive $B/shared $B/etc/skel/.config
  cat > $B/etc/skel/.bashrc <<'E'
[[ $- != *i* ]] && return
alias ls='ls --color=auto' ll='ls -la --color=auto' grep='grep --color=auto'
set +H
PS1='\[\e[38;5;215m\]\u@\h\[\e[0m\] \[\e[38;5;115m\]\w\[\e[0m\] \$ '
# Every finished command leaves its exit code here. The bridge reads it.
PROMPT_COMMAND='printf "%s\n" "$?" >> /tmp/.egg-done'
E
  cat > $B/etc/tmux.conf <<'E'
set -g history-limit 20000
set -g status-style bg=colour23,fg=colour223
set -g mouse on
set -g default-terminal tmux-256color
E
  shift_ids $B $SHIFT
}

pc() {
  local n=$1 H=$EGG/pc/$1; mkdir -p $H/disk
  if [ ! -e $H/disk.img ]; then truncate -s $SIZE $H/disk.img; mkfs.ext4 -q -E lazy_itable_init=1,lazy_journal_init=1 -m 0 $H/disk.img; fi
  mountpoint -q $H/disk || mount -o loop,noatime $H/disk.img $H/disk
  mkdir -p $H/disk/{layers,system,work,drive,mnt}
  if [ -z "$(ls $H/disk/layers)" ]; then
    mount -t overlay overlay -o lowerdir=$B,upperdir=$H/disk/system,workdir=$H/disk/work $H/disk/mnt
    local M=$H/disk/mnt
    # User programs of the base read and write with the shifted numbers, so they must run inside the user range.
    systemd-nspawn -q --pipe --register=no --keep-unit --resolv-conf=off --timezone=off --private-users=$SHIFT:65536 --private-users-ownership=no -D $M /bin/bash -c "
      useradd -m -G wheel,audio,video,input -s /bin/bash $n; echo $n-pc > /etc/hostname; echo EGG_USER=$n > /etc/egg-user
      systemd-machine-id-setup >/dev/null; ssh-keygen -A >/dev/null; su - $n -c 'xdg-user-dirs-update; ln -s /drive ~/drive; ln -s /shared ~/shared'
      printf '%s\\n' --user-data-dir=/home/$n/.config/browser --remote-debugging-port=9222 --no-first-run > /home/$n/.config/chromium-flags.conf; chown $n:$n /home/$n/.config/chromium-flags.conf" </dev/null
    umount $M; mv $H/disk/system $H/disk/layers/000; rm -rf $H/disk/work; mkdir -p $H/disk/{system,work}
    chown $((SHIFT)):$((SHIFT)) $H/disk/system
    mkdir -p $H/disk/drive/{world,downloads}; chown -R $((SHIFT+1000)):$((SHIFT+1000)) $H/disk/drive
  fi
  chown $((SHIFT+1000)):$((SHIFT+1000)) $EGG/shared; chmod 2777 $EGG/shared
  echo "$n is ready"
}

case "$1" in tools) tools ;; base) base ;; dress) dress ;; pc) pc "$2" ;; *) sed -n 2,9p "$0" ;; esac
