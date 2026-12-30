Option Explicit
On Error Resume Next

Dim SapGuiAuto, app, conn, sess, shell, txt, lineCount, i, lineText, outText, maxLines, maxChars
maxLines = 1500
maxChars = 60000

Set SapGuiAuto = GetObject("SAPGUI")
If Err.Number <> 0 Or SapGuiAuto Is Nothing Then
  WScript.Echo "ERR_SAPGUI:" & Err.Number & ":" & Err.Description
  WScript.Quit 0
End If
Set app = SapGuiAuto.GetScriptingEngine
If Err.Number <> 0 Or app Is Nothing Then
  WScript.Echo "ERR_ENGINE:" & Err.Number & ":" & Err.Description
  WScript.Quit 0
End If

Set sess = Nothing
Err.Clear
Set sess = app.ActiveSession
If Err.Number <> 0 Then
  Err.Clear
  Set sess = Nothing
End If

If sess Is Nothing Then
  For i = 0 To app.Connections.Count - 1
    Set conn = app.Connections.ElementAt(i)
    If conn.Sessions.Count > 0 Then
      Set sess = conn.Sessions.ElementAt(0)
      Exit For
    End If
  Next
End If

If sess Is Nothing Then
  WScript.Echo "ERR_NO_SESS"
  WScript.Quit 0
End If

WScript.Echo "PROG:" & sess.Info.Program & "|TCODE:" & sess.Info.Transaction & "|SCREEN:" & sess.Info.ScreenNumber

Err.Clear
Set shell = sess.findById("wnd[0]/usr/cntlEDITOR/shellcont/shell")
If Err.Number <> 0 Or shell Is Nothing Then
  WScript.Echo "EDITOR_NOT_FOUND:" & Err.Number & ":" & Err.Description
  WScript.Quit 0
End If

txt = ""
Err.Clear
On Error Resume Next
txt = ""
txt = shell.Text
If Err.Number <> 0 Or InStr(1, txt, "AbapEditor", vbTextCompare) > 0 Then txt = ""
WScript.Echo "TEXT_LEN:" & Len(txt) & "|ERR:" & Err.Number
Err.Clear

If Len(Trim(txt)) = 0 Or InStr(1, txt, "AbapEditor", vbTextCompare) > 0 Then
  txt = ""
  lineCount = 0
  lineCount = shell.GetLineCount()
  WScript.Echo "LINE_COUNT:" & lineCount & "|ERR:" & Err.Number
  Err.Clear
  If lineCount > 0 Then
    outText = ""
    For i = 0 To lineCount - 1
      If i >= maxLines Then
        outText = outText & vbCrLf & "... [TRUNCATED at " & maxLines & " lines]"
        Exit For
      End If
      Err.Clear
      lineText = ""
      lineText = shell.GetLineText(i)
      If Err.Number = 0 Then outText = outText & lineText & vbCrLf
    Next
    txt = outText
  End If
End If

If Len(txt) > maxChars Then
  txt = Left(txt, maxChars) & vbCrLf & "... [TRUNCATED at " & maxChars & " chars]"
End If

WScript.Echo "---SOURCE_START---"
WScript.Echo txt
WScript.Echo "---SOURCE_END---"