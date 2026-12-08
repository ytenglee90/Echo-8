param([Parameter(Mandatory=$true)][uint32]$RootProcessId)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
public static class Echo8TokenProbe {
 [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr OpenProcess(uint access,bool inherit,uint id);
 [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
 [DllImport("advapi32.dll",SetLastError=true)] static extern bool OpenProcessToken(IntPtr process,uint access,out IntPtr token);
 [DllImport("advapi32.dll",SetLastError=true)] static extern bool GetTokenInformation(IntPtr token,int kind,IntPtr buffer,int length,out int needed);
 [DllImport("advapi32.dll")] static extern bool IsTokenRestricted(IntPtr token);
 [DllImport("advapi32.dll")] static extern IntPtr GetSidSubAuthorityCount(IntPtr sid);
 [DllImport("advapi32.dll")] static extern IntPtr GetSidSubAuthority(IntPtr sid,uint index);
 public static int[] Read(uint id) {
  IntPtr process=OpenProcess(0x1000,false,id),token=IntPtr.Zero,buffer=IntPtr.Zero;
  if(process==IntPtr.Zero)throw new Win32Exception(Marshal.GetLastWin32Error());
  try {
   if(!OpenProcessToken(process,8,out token))throw new Win32Exception(Marshal.GetLastWin32Error());
   int needed;GetTokenInformation(token,25,IntPtr.Zero,0,out needed);buffer=Marshal.AllocHGlobal(needed);
   if(!GetTokenInformation(token,25,buffer,needed,out needed))throw new Win32Exception(Marshal.GetLastWin32Error());
   IntPtr sid=Marshal.ReadIntPtr(buffer);uint last=(uint)(Marshal.ReadByte(GetSidSubAuthorityCount(sid))-1);int integrity=Marshal.ReadInt32(GetSidSubAuthority(sid,last));
   Marshal.FreeHGlobal(buffer);buffer=Marshal.AllocHGlobal(4);int appContainer=GetTokenInformation(token,29,buffer,4,out needed)?Marshal.ReadInt32(buffer):0;
   return new int[]{integrity,IsTokenRestricted(token)?1:0,appContainer};
  } finally {if(buffer!=IntPtr.Zero)Marshal.FreeHGlobal(buffer);if(token!=IntPtr.Zero)CloseHandle(token);CloseHandle(process);}
 }
}
'@
$allProcesses = @(Get-CimInstance Win32_Process -Filter "Name = 'firefox.exe'")
$descendantIds = [System.Collections.Generic.HashSet[uint32]]::new()
[void]$descendantIds.Add($RootProcessId)
do {
 $added = $false
 foreach($candidate in $allProcesses) { if($descendantIds.Contains([uint32]$candidate.ParentProcessId) -and $descendantIds.Add([uint32]$candidate.ProcessId)) { $added = $true } }
} while($added)
$result = foreach($candidate in $allProcesses) {
 if(-not $descendantIds.Contains([uint32]$candidate.ProcessId)) { continue }
 $role = if($candidate.ProcessId -eq $RootProcessId) { 'parent' } elseif($candidate.CommandLine -match '(tab|gpu|rdd|socket|utility|gmplugin)\s*"?$') { $Matches[1] } else { 'child' }
 $token = [Echo8TokenProbe]::Read([uint32]$candidate.ProcessId)
 [ordered]@{processId=$candidate.ProcessId;role=$role;integrityRid=$token[0];restricted=($token[1] -eq 1);appContainer=($token[2] -ne 0)}
}
@($result) | ConvertTo-Json -Depth 4 -Compress
