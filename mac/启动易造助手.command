#!/bin/zsh
set -eu
cd "$(dirname "$0")"
case "$(/usr/bin/uname -m)" in
  arm64) arch=arm64 ;;
  x86_64) arch=x64 ;;
  *) echo "不支持当前芯片"; exit 1 ;;
esac
exec "./runtime/$arch/Electron.app/Contents/MacOS/Electron" "$PWD/app"
