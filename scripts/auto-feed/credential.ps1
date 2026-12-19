$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
public static class FeedCredential {
    const string Target = "XTT-AutoFeed";
    [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
    struct Credential {
        public uint Flags, Type;
        public string Name, Comment;
        public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
        public uint Size;
        public IntPtr Blob;
        public uint Persist, AttributeCount;
        public IntPtr Attributes;
        public string Alias, User;
    }
    [DllImport("advapi32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern bool CredWriteW(ref Credential c, uint flags);
    [DllImport("advapi32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern bool CredReadW(string name, uint type, uint flags, out IntPtr result);
    [DllImport("advapi32.dll")]
    static extern void CredFree(IntPtr ptr);
    public static void Store(string value) {
        var c = new Credential {Type=1, Name=Target, User=Environment.UserName, Persist=2,
            Size=(uint)value.Length*2, Blob=Marshal.StringToCoTaskMemUni(value)};
        try {
            if(!CredWriteW(ref c,0)) throw new Win32Exception();
        } finally { Marshal.ZeroFreeCoTaskMemUnicode(c.Blob); }
    }
    public static string Read() {
        IntPtr ptr;
        if(!CredReadW(Target,1,0,out ptr)) throw new Win32Exception();
        try {
            var c = (Credential)Marshal.PtrToStructure(ptr,typeof(Credential));
            return Marshal.PtrToStringUni(c.Blob,(int)c.Size/2);
        } finally { CredFree(ptr); }
    }
}
'@
