Option Explicit
Dim tcode, SapGuiAuto, app, i, conn, sess
If WScript.Arguments.Count = 0 Then WScript.Quit 0
tcode = UCase(Trim(WScript.Arguments(0)))
Set SapGuiAuto = GetObject("SAPGUI")
Set app = SapGuiAuto.GetScriptingEngine
Set sess = Nothing
On Error Resume Next
For i = 0 To app.Connections.Count - 1
  Set conn = app.Connections.ElementAt(i)
  If conn.Sessions.Count > 0 Then
    Set sess = conn.Sessions.ElementAt(0)
    If Err.Number = 0 Then Exit For
    Err.Clear
  End If
Next
On Error GoTo 0
If sess Is Nothing Then
  WScript.Echo "ERR_NO_SESS conns=" & app.Connections.Count
  WScript.Quit 0
End If
sess.findById("wnd[0]/tbar[0]/okcd").Text = "/n" & tcode
sess.findById("wnd[0]").sendVKey 0
WScript.Echo "Opened: " & sess.Info.Transaction
WScript.Echo "Title: " & sess.findById("wnd[0]/titl").Text
WScript.Echo "Status: " & sess.findById("wnd[0]/sbar").Text