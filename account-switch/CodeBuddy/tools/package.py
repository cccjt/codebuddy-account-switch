"""Build a dependency-free VSIX; no credentials or runtime data are packaged."""
import json
from pathlib import Path
import sys
import zipfile
from xml.sax.saxutils import escape

root=Path(__file__).resolve().parent.parent
plugin_root=sys.argv[1] if len(sys.argv)>1 else str(root)
app_root=sys.argv[2] if len(sys.argv)>2 else r'D:\soft\ide\CodeBuddy CN\resources\app'
version=json.loads((root/'extension'/'package.json').read_text('utf8'))['version']
output=root/f'codebuddy-account-switch-{version}.vsix'
manifest=f'''<?xml version="1.0" encoding="utf-8"?><PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011"><Metadata><Identity Language="zh-CN" Id="codebuddy-account-switch" Version="{version}" Publisher="local"/><DisplayName>CodeBuddy 多账号</DisplayName><Description xml:space="preserve">多账号热切换与共享本地任务</Description><Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="^1.95.0"/></Properties></Metadata><Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation><Dependencies/><Assets><Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/></Assets></PackageManifest>'''
types='''<?xml version="1.0" encoding="utf-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="json" ContentType="application/json"/><Default Extension="cjs" ContentType="application/javascript"/><Default Extension="js" ContentType="application/javascript"/><Default Extension="css" ContentType="text/css"/><Default Extension="html" ContentType="text/html"/><Default Extension="vsixmanifest" ContentType="text/xml"/></Types>'''
with zipfile.ZipFile(output,'w',zipfile.ZIP_DEFLATED) as z:
 z.writestr('extension.vsixmanifest',manifest)
 z.writestr('[Content_Types].xml',types)
 for p in sorted((root/'extension').iterdir()):
  if p.is_file() and p.name!='location.json':z.write(p,'extension/'+p.name)
 z.writestr('extension/location.json',json.dumps(dict(pluginRoot=plugin_root,appRoot=app_root),ensure_ascii=False))
print(output)
