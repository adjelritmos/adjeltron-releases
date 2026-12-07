// Atualizações da app desktop: a última Release do repositório público adjeltron-releases (o mesmo
// que a página /descarregar do site usa). A interface pergunta (update_check), avisa e, com o botão
// "Atualizar", chama update_install:
//  - macOS: descarrega o .dmg, monta-o, substitui a adjeltron.app que está a correr e reabre-a;
//    se não tiver permissão para escrever na pasta da app, abre o .dmg (arrastar para Aplicações);
//  - Windows: descarrega o instalador (setup.exe), abre-o e fecha a app para ele a poder substituir;
//  - outros sistemas: abre a página da Release no browser.
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

const REPO: &str = "adjelritmos/adjeltron-releases";

#[derive(Serialize)]
pub struct UpdateInfo {
    current: String,
    version: String,
    available: bool,
    notes: String,
    page: String,
    /// instalador deste sistema (None: só a página)
    asset: Option<String>,
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent("adjeltron-desktop")
        .connect_timeout(Duration::from_secs(15))
        .build()
        .map_err(|e| e.to_string())
}

// "v0.12.0" → [0, 12, 0] (o que não for número conta como 0)
fn parse(v: &str) -> [u64; 3] {
    let mut out = [0; 3];
    for (i, p) in v.trim().trim_start_matches('v').split(['.', '-', '+']).take(3).enumerate() {
        out[i] = p.parse().unwrap_or(0);
    }
    out
}

fn pick_asset(assets: &[serde_json::Value]) -> Option<String> {
    let names: Vec<(String, String)> = assets
        .iter()
        .filter_map(|a| Some((a["name"].as_str()?.to_lowercase(), a["browser_download_url"].as_str()?.to_string())))
        .collect();
    let find = |suffix: &str| names.iter().find(|(n, _)| n.ends_with(suffix)).map(|(_, u)| u.clone());
    if cfg!(target_os = "macos") {
        find("universal.dmg").or_else(|| find(".dmg"))
    } else if cfg!(target_os = "windows") {
        find("setup.exe").or_else(|| find(".exe"))
    } else {
        None
    }
}

#[tauri::command]
pub async fn update_check(app: tauri::AppHandle) -> Result<UpdateInfo, String> {
    let current = app.package_info().version.to_string();
    let body = client()?
        .get(format!("https://api.github.com/repos/{REPO}/releases/latest"))
        .header("accept", "application/vnd.github+json")
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|e| e.to_string())?
        .text()
        .await
        .map_err(|e| e.to_string())?;
    let d: serde_json::Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
    let version = d["tag_name"].as_str().unwrap_or("").trim_start_matches('v').to_string();
    let assets = d["assets"].as_array().cloned().unwrap_or_default();
    Ok(UpdateInfo {
        available: !version.is_empty() && parse(&version) > parse(&current),
        current,
        version,
        notes: d["body"].as_str().unwrap_or("").to_string(),
        page: d["html_url"].as_str().map(String::from).unwrap_or_else(|| format!("https://github.com/{REPO}/releases/latest")),
        asset: pick_asset(&assets),
    })
}

// só endereços do repositório das releases (a interface não abre nem descarrega outra coisa)
fn check_url(url: &str) -> Result<(), String> {
    if url.starts_with(&format!("https://github.com/{REPO}/")) {
        Ok(())
    } else {
        Err(tr!("Endereço de atualização inválido".into(), "Invalid update address".into()))
    }
}

fn open_external(target: &str) -> Result<(), String> {
    let r = if cfg!(target_os = "macos") {
        Command::new("open").arg(target).spawn()
    } else if cfg!(target_os = "windows") {
        Command::new("cmd").args(["/C", "start", "", target]).spawn()
    } else {
        Command::new("xdg-open").arg(target).spawn()
    };
    r.map(|_| ()).map_err(|e| e.to_string())
}

// abre a página da Release (notas da versão) no browser
#[tauri::command]
pub fn update_open_page(url: String) -> Result<(), String> {
    check_url(&url)?;
    open_external(&url)
}

/// "restart": a app vai fechar e reabrir já atualizada (ou o instalador do Windows está aberto);
/// "manual": abriu-se o instalador/página para o utilizador terminar
#[tauri::command]
pub async fn update_install(app: tauri::AppHandle, url: String) -> Result<String, String> {
    check_url(&url)?;
    let name = url.rsplit('/').next().unwrap_or("adjeltron-update").to_string();
    let dir = std::env::temp_dir().join("adjeltron-update");
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join(&name);

    let bytes = client()?
        .get(&url)
        .timeout(Duration::from_secs(600))
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|e| tr!(format!("Não foi possível descarregar a atualização: {e}"), format!("Could not download the update: {e}")))?
        .bytes()
        .await
        .map_err(|e| e.to_string())?;
    std::fs::write(&file, &bytes).map_err(|e| e.to_string())?;

    let mode = tauri::async_runtime::spawn_blocking(move || install(&file, &dir)).await.map_err(|e| e.to_string())??;
    if mode == "restart" {
        // (um instante para a resposta chegar à janela antes de a app fechar)
        let h = app.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(Duration::from_millis(400)).await;
            h.exit(0);
        });
    }
    Ok(mode.into())
}

#[cfg(target_os = "macos")]
fn install(dmg: &Path, dir: &Path) -> Result<&'static str, String> {
    // a .app que está a correr: …/adjeltron.app/Contents/MacOS/adjeltron
    let bundle: Option<PathBuf> = std::env::current_exe()
        .ok()
        .and_then(|p| p.ancestors().nth(3).map(Path::to_path_buf))
        .filter(|p| p.extension().is_some_and(|e| e == "app"));
    let Some(bundle) = bundle else {
        open_external(&dmg.display().to_string())?;
        return Ok("manual");
    };
    let mnt = dir.join("mnt");
    let ok = Command::new("hdiutil")
        .args(["attach", "-nobrowse", "-readonly", "-noautoopen", "-mountpoint"])
        .arg(&mnt)
        .arg(dmg)
        .status()
        .map_err(|e| e.to_string())?
        .success();
    if !ok {
        return Err(tr!("Não foi possível abrir o .dmg da atualização".into(), "Could not open the update .dmg".into()));
    }
    let result = replace_bundle(&mnt, &bundle);
    let _ = Command::new("hdiutil").args(["detach", "-force"]).arg(&mnt).status();
    match result {
        Ok(()) => {
            // reabre a app nova quando esta tiver fechado
            let _ = Command::new("sh")
                .arg("-c")
                .arg("sleep 1.5; open -n \"$0\"")
                .arg(&bundle)
                .spawn();
            Ok("restart")
        }
        // sem permissão para escrever na pasta da app: o utilizador arrasta-a do .dmg
        Err(_) => {
            open_external(&dmg.display().to_string())?;
            Ok("manual")
        }
    }
}

#[cfg(target_os = "macos")]
fn replace_bundle(mnt: &Path, bundle: &Path) -> Result<(), String> {
    let src = std::fs::read_dir(mnt)
        .map_err(|e| e.to_string())?
        .filter_map(|e| e.ok().map(|e| e.path()))
        .find(|p| p.extension().is_some_and(|e| e == "app"))
        .ok_or("sem .app no .dmg")?;
    let parent = bundle.parent().ok_or("sem pasta")?;
    let new = parent.join(".adjeltron-update.app");
    let old = parent.join(".adjeltron-old.app");
    let _ = std::fs::remove_dir_all(&new);
    let _ = std::fs::remove_dir_all(&old);
    // ditto mantém as ligações simbólicas e os atributos da .app
    if !Command::new("ditto").arg(&src).arg(&new).status().map_err(|e| e.to_string())?.success() {
        let _ = std::fs::remove_dir_all(&new);
        return Err("ditto".into());
    }
    let _ = Command::new("xattr").args(["-dr", "com.apple.quarantine"]).arg(&new).status();
    std::fs::rename(bundle, &old).map_err(|e| {
        let _ = std::fs::remove_dir_all(&new);
        e.to_string()
    })?;
    if let Err(e) = std::fs::rename(&new, bundle) {
        let _ = std::fs::rename(&old, bundle); // volta a pôr a antiga
        return Err(e.to_string());
    }
    let _ = std::fs::remove_dir_all(&old);
    Ok(())
}

#[cfg(target_os = "windows")]
fn install(exe: &Path, _dir: &Path) -> Result<&'static str, String> {
    // o instalador NSIS substitui a versão instalada; a app fecha para libertar os ficheiros
    Command::new(exe).spawn().map_err(|e| e.to_string())?;
    Ok("restart")
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn install(file: &Path, _dir: &Path) -> Result<&'static str, String> {
    open_external(&file.display().to_string())?;
    Ok("manual")
}

#[cfg(test)]
mod tests {
    use super::parse;
    #[test]
    fn versions() {
        assert!(parse("v0.12.0") > parse("0.11.0"));
        assert!(parse("0.11.1") > parse("0.11.0"));
        assert!(parse("1.0.0") > parse("0.99.9"));
        assert!(parse("v0.9.0") < parse("0.11.0")); // (não 0.9 > 0.11 como texto)
        assert!(parse("0.11.0") == parse("v0.11.0"));
    }
}
