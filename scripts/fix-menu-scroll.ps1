$path = "apps/web/src/App.tsx"
$content = [System.IO.File]::ReadAllText($path)

$oldImport = 'import { useCallback, useEffect, useState, type FormEvent } from "react";'
if (-not $content.Contains($oldImport)) { throw "React import not found. No changes made." }

$content = $content.Replace(
    $oldImport,
    'import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";'
)

$oldState = '  const [menuLoading, setMenuLoading] = useState(false);'
if (-not $content.Contains($oldState)) { throw "Menu loading state not found. No changes made." }

$content = $content.Replace(
    $oldState,
    $oldState + "`r`n  const menuSectionRef = useRef<HTMLElement | null>(null);"
)

$marker = '  function handleAuthenticated(result: AuthResult) {'
if (-not $content.Contains($marker)) { throw "Insertion point not found. No changes made." }

$effect = @"
  useEffect(() => {
    if (selectedRestaurant && !menuLoading) {
      menuSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
    }
  }, [selectedRestaurant, menuLoading]);

"@

$content = $content.Replace($marker, $effect + $marker)

$oldSection = '<section className="menu-section">'
if (-not $content.Contains($oldSection)) { throw "Menu section not found. No changes made." }

$content = $content.Replace(
    $oldSection,
    '<section ref={menuSectionRef} className="menu-section">'
)

[System.IO.File]::WriteAllText((Resolve-Path $path), $content)
Write-Host "Menu auto-scroll fix applied successfully."
