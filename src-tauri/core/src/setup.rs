use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::fs::{self, DirBuilder, File};
use std::io::{self, ErrorKind, Read, Write};
use std::path::{Path, PathBuf};

const MAX_SETTINGS_BYTES: u64 = 64 * 1024;

#[derive(Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct SetupSettings {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub provider: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub base_url: Option<String>,
}

#[derive(Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct SettingsFile {
    setup_completed: bool,
    #[serde(flatten)]
    selection: SetupSettings,
    #[serde(flatten)]
    other: Map<String, Value>,
}

pub struct SetupStorage {
    pub files_dir: PathBuf,
    settings_path: PathBuf,
    stored: SettingsFile,
}

impl SetupStorage {
    pub fn initialize(config_dir: &Path, data_dir: &Path) -> io::Result<Self> {
        private_dir(config_dir)?;
        private_dir(data_dir)?;
        let files_dir = data_dir.join("files");
        private_dir(&files_dir)?;
        let settings_path = config_dir.join("settings.json");
        let stored = match read_settings(&settings_path) {
            Ok(value) => value,
            Err(err) if err.kind() == ErrorKind::NotFound => {
                let initial = SettingsFile::default();
                match write_settings(&settings_path, &initial, false) {
                    Ok(()) => initial,
                    Err(err) if err.kind() == ErrorKind::AlreadyExists => {
                        read_settings(&settings_path)?
                    }
                    Err(err) => return Err(err),
                }
            }
            Err(err) => return Err(err),
        };
        Ok(Self {
            files_dir,
            settings_path,
            stored,
        })
    }

    pub fn completed(&self) -> bool {
        self.stored.setup_completed
    }

    pub fn selection(self) -> SetupSettings {
        self.stored.selection
    }

    pub fn complete(&mut self, selection: Option<SetupSettings>) -> io::Result<()> {
        if !self.completed() {
            if let Some(selection) = selection {
                self.stored.selection = selection;
            }
            self.stored.setup_completed = true;
            if let Err(err) = write_settings(&self.settings_path, &self.stored, true) {
                self.stored.setup_completed = false;
                return Err(err);
            }
        }
        Ok(())
    }
}

fn private_dir(path: &Path) -> io::Result<()> {
    let mut builder = DirBuilder::new();
    builder.recursive(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        builder.mode(0o700);
    }
    builder.create(path)?;
    let metadata = fs::symlink_metadata(path)?;
    if !metadata.is_dir() {
        return Err(io::Error::new(
            ErrorKind::InvalidData,
            "not an application directory",
        ));
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if metadata.permissions().mode() & 0o777 != 0o700 {
            fs::set_permissions(path, fs::Permissions::from_mode(0o700))?;
        }
    }
    Ok(())
}

fn read_settings(path: &Path) -> io::Result<SettingsFile> {
    if !fs::symlink_metadata(path)?.is_file() {
        return Err(io::Error::new(
            ErrorKind::InvalidData,
            "not a settings file",
        ));
    }
    let file = File::open(path)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if file.metadata()?.permissions().mode() & 0o777 != 0o600 {
            file.set_permissions(fs::Permissions::from_mode(0o600))?;
        }
    }
    let mut contents = Vec::new();
    file.take(MAX_SETTINGS_BYTES + 1)
        .read_to_end(&mut contents)?;
    if contents.len() as u64 > MAX_SETTINGS_BYTES {
        return Err(io::Error::new(
            ErrorKind::InvalidData,
            "settings file is too large",
        ));
    }
    serde_json::from_slice(&contents).map_err(io::Error::other)
}

fn write_settings(path: &Path, settings: &SettingsFile, replace: bool) -> io::Result<()> {
    let mut contents = serde_json::to_vec_pretty(settings).map_err(io::Error::other)?;
    contents.push(b'\n');
    if contents.len() as u64 > MAX_SETTINGS_BYTES {
        return Err(io::Error::new(
            ErrorKind::InvalidData,
            "settings file is too large",
        ));
    }
    let dir = path.parent().ok_or(ErrorKind::InvalidInput)?;
    let mut staged = tempfile::NamedTempFile::new_in(dir)?;
    staged.write_all(&contents)?;
    staged.as_file().sync_all()?;
    if replace {
        staged.persist(path)?;
    } else {
        staged.persist_noclobber(path)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn first_launch_completion_and_relaunch() -> io::Result<()> {
        let root = tempfile::tempdir()?;
        let config = root.path().join("config/pagelm");
        let data = root.path().join("data/pagelm");
        fs::write(root.path().join("data"), "blocked")?;
        assert!(SetupStorage::initialize(&config, &data).is_err());
        assert!(!config.join("settings.json").exists());
        fs::remove_file(root.path().join("data"))?;

        let first = SetupStorage::initialize(&config, &data)?;
        assert!(!first.completed());
        assert!(first.files_dir.is_dir());
        let settings = config.join("settings.json");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            for dir in [&config, &data, &first.files_dir] {
                assert_eq!(fs::metadata(dir)?.permissions().mode() & 0o777, 0o700);
            }
            assert_eq!(fs::metadata(&settings)?.permissions().mode() & 0o777, 0o600);
        }

        fs::write(&settings, r#"{"theme":"dark","setupCompleted":false}"#)?;
        let mut setup = SetupStorage::initialize(&config, &data)?;
        fs::rename(&settings, config.join("saved.json"))?;
        fs::create_dir(&settings)?;
        assert!(setup.complete(None).is_err());
        assert!(!setup.completed());
        fs::remove_dir(&settings)?;
        fs::rename(config.join("saved.json"), &settings)?;
        setup.complete(Some(SetupSettings {
            provider: Some("openai".into()),
            model: Some("test-model".into()),
            base_url: None,
        }))?;
        let mut relaunch = SetupStorage::initialize(&config, &data)?;
        assert!(relaunch.completed());
        relaunch.complete(Some(SetupSettings::default()))?;
        assert_eq!(relaunch.selection().model.as_deref(), Some("test-model"));
        let json: Value = serde_json::from_slice(&fs::read(&settings)?)?;
        assert_eq!(json["theme"], "dark");
        assert_eq!(json["setupCompleted"], true);
        assert!(json.get("apiKey").is_none());
        Ok(())
    }
}
