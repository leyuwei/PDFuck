import { shell } from 'electron'
import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { open, writeFile } from 'node:fs/promises'
import { dirname,join } from 'node:path'
import { promisify } from 'node:util'
const execute = promisify(execFile)
const quote=(s:string)=>"'"+s.replaceAll("'","'\\''")+"'"
export function macUpdateTarget(running: string): string {
 return running.startsWith('/Volumes/') || running.includes('/AppTranslocation/') ? '/Applications/PDFuck.app' : running
}
export function macUpdateScript(installer:string,target:string,version:string,pid:number,arch:string,scriptPath:string,failureMessage='Installation failed. The downloaded installer is retained.',running=target):string {
 if(!/^\d+(\.\d+){1,3}$/.test(version)||!Number.isSafeInteger(pid)||!['arm64','x64'].includes(arch)||!target.endsWith('.app'))throw Error('updates.unavailable')
 const elevate=JSON.stringify(`/bin/bash ${quote(scriptPath)} --elevated`)
 return `#!/bin/bash
set -euo pipefail
archive=${quote(installer)}
target=${quote(target)}
running=${quote(running)}
mount=''
backup=''
stage=''
work=''
installed=''
mode="\u0024{1:-}"
cleanup() {
 code=$?
 if [[ -n "$mount" ]]; then /usr/bin/hdiutil detach "$mount" -quiet || true; /bin/rmdir "$mount" || true; fi
 if [[ $code != 0 ]]; then
  if [[ -n "$installed" ]]; then /bin/mv "$target" "$work/failed.app" || true; fi
  if [[ -d "$backup" && ! -e "$target" ]]; then /bin/mv "$backup" "$target" || return; fi
  if [[ "$mode" == --install ]]; then
   /usr/bin/osascript -e ${quote('display alert "PDFuck" message '+JSON.stringify(failureMessage))} || true
   if [[ -d "$running" ]]; then /usr/bin/open "$running" || true; fi
  fi
 fi
 if [[ -n "$work" ]]; then /bin/rm -rf "$work"; fi
}
trap cleanup EXIT
if [[ "$mode" != --check ]]; then
 while /bin/kill -0 ${pid} 2>/dev/null; do /bin/sleep 1; done
fi
if [[ "$mode" == --install && ! -w "$(/usr/bin/dirname "$target")" ]]; then
 /usr/bin/osascript -e ${quote('do shell script '+elevate+' with administrator privileges')}
 /usr/bin/open "$target"
 exit 0
fi
mount=$(/usr/bin/mktemp -d)
/usr/bin/hdiutil attach "$archive" -readonly -nobrowse -noautoopen -mountpoint "$mount"
source="$mount/PDFuck.app"
[[ "$('/usr/libexec/PlistBuddy' -c 'Print :CFBundleIdentifier' "$source/Contents/Info.plist")" == cn.pdfuck.app ]]
[[ "$('/usr/libexec/PlistBuddy' -c 'Print :CFBundleShortVersionString' "$source/Contents/Info.plist")" == ${quote(version)} ]]
/usr/bin/codesign --verify --deep --strict "$source"
/usr/bin/file -b "$source/Contents/MacOS/PDFuck" | /usr/bin/grep -w ${arch==='arm64'?'arm64':'x86_64'} >/dev/null
if [[ "$mode" == --check ]]; then exit 0; fi
# Close any remaining instances after validating the installer, before replacing the bundle.
while read -r app_pid executable; do
 case "$executable" in
  "$running/Contents/MacOS/PDFuck"|*/PDFuck.app/Contents/MacOS/PDFuck)
   /bin/kill -KILL "$app_pid" 2>/dev/null || ! /bin/kill -0 "$app_pid" 2>/dev/null ;;
 esac
done < <(/bin/ps -ww -axo pid=,comm=)
work=$(/usr/bin/mktemp -d "$target.update.XXXXXX")
backup="$work/previous.app"
stage="$work/PDFuck.app"
/usr/bin/ditto "$source" "$stage"
if [[ -d "$target" ]]; then /bin/mv "$target" "$backup"; fi
/bin/mv "$stage" "$target"
installed=1
if [[ "$mode" == --install ]]; then /usr/bin/open "$target"; fi
`
}
export async function prepareUpdateLaunch(root:string,file:string,version:string,executable:string,platform:string,arch:string,failureMessage:string):Promise<()=>Promise<void>>{
 if(platform==='win32')return async()=>{
  // Windows Shell handles elevation for the per-machine NSIS installer.
  const error=await shell.openPath(file)
  if(error)throw Error(error)
 }
 if(platform!=='darwin')throw Error('updates.unavailable')
 const running=dirname(dirname(dirname(executable))),target=macUpdateTarget(running)
 const script=join(root,'install-update.sh')
 await writeFile(script,macUpdateScript(file,target,version,process.pid,arch,script,failureMessage,running),{mode:0o700})
 await execute('/bin/bash',[script,'--check'],{cwd:root,timeout:120_000})
 return async()=>{
  const log=await open(join(root,'install-update.log'),'w',0o600)
  try {
   const child=spawn('/bin/bash',[script,'--install'],{detached:true,stdio:['ignore',log.fd,log.fd],cwd:root})
   await once(child,'spawn')
   child.unref()
  } finally { await log.close() }
 }
}
