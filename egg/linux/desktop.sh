#!/bin/bash
# The desktop of one computer. The screen itself (:0) is owned by the outer system.
export DISPLAY=:0 XDG_RUNTIME_DIR=/run/user/$(id -u) XDG_CURRENT_DESKTOP=XFCE XDG_SESSION_TYPE=x11 LANG=en_US.UTF-8 GTK_THEME=Adwaita:dark
export LIBGL_ALWAYS_SOFTWARE=1 GALLIUM_DRIVER=llvmpipe LP_NUM_THREADS=3 NO_AT_BRIDGE=1
if [ ! -d "$XDG_RUNTIME_DIR" ]; then sudo install -d -o "$(id -u)" -g "$(id -g)" -m 700 "$XDG_RUNTIME_DIR"; fi
[ -d /drive/world ] || mkdir -p /drive/world /drive/downloads 2>/dev/null
for _ in $(seq 50); do xset q >/dev/null 2>&1 && break; sleep .1; done
xset s off -dpms
# The monitor says 1280 x 1024 whatever its real size is, and half a taskbar would sit below the edge.
read -r W H < <(xrandr | sed -n 's/.*current \([0-9]*\) x \([0-9]*\).*/\1 \2/p'); O=$(xrandr | awk '/ connected/{print $1; exit}')
xrandr --newmode egg 60 $W $((W+1)) $((W+2)) $((W+3)) $H $((H+1)) $((H+2)) $((H+3)); xrandr --addmode "$O" egg; xrandr --output "$O" --mode egg
exec dbus-run-session -- bash -c '
  env | grep -E "^(DISPLAY|DBUS_SESSION_BUS_ADDRESS|XDG_|LANG|GTK_THEME|LIBGL|GALLIUM|LP_NUM|NO_AT|HOME|USER|PATH)" | sed "s/^/export /; s/=\(.*\)/=\x27\1\x27/" > "$XDG_RUNTIME_DIR/egg-env"
  xfsettingsd --daemon >/dev/null 2>&1
  xfconf-query -c xsettings -p /Net/IconThemeName -n -t string -s Papirus-Dark 2>/dev/null
  xfconf-query -c xfwm4 -p /general/use_compositing -n -t bool -s false 2>/dev/null
  xfwm4 --replace >/dev/null 2>&1 &
  W=$!
  sleep .4
  xfdesktop >/dev/null 2>&1 &
  xfce4-panel --disable-wm-check >/dev/null 2>&1 &
  tmux new-session -d -s main -x 104 -y 26 -c "$HOME" 2>/dev/null
  ( sleep .8; exec xfce4-terminal --disable-server --title=Terminal --geometry=104x26+60+70 --hide-menubar -x tmux attach -t main ) >/dev/null 2>&1 &
  wait $W'
