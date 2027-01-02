//! Total application memory telemetry across the native process tree.
//!
//! Tauri uses the operating system WebView, which spawns helper processes
//! (WebKitWebProcess / WebKitNetworkProcess on Linux, WebContent / Networking on
//! macOS, MSEdgeWebView2 on Windows). Measuring only the main process would
//! under-report memory, so this module walks parent/child PIDs and adds every
//! descendant's resident set size. The result is an RSS sum (an estimate, not a
//! claim of unique physical memory, because shared pages can be counted twice).

use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet, VecDeque};
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawProcess {
    pub pid: u32,
    pub parent_pid: Option<u32>,
    pub name: String,
    pub resident_bytes: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessMemory {
    pub pid: u32,
    pub parent_pid: Option<u32>,
    pub name: String,
    pub resident_bytes: u64,
    pub is_webview: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MemorySnapshot {
    pub platform: String,
    pub available: bool,
    pub total_bytes: u64,
    pub main_bytes: u64,
    pub child_bytes: u64,
    pub webview_bytes: u64,
    pub process_count: usize,
    pub processes: Vec<ProcessMemory>,
    pub source: String,
    pub measurement: String,
    pub measured_at_unix_ms: u64,
    pub notes: Vec<String>,
}

const RSS_NOTE: &str = "Sum of resident set size (RSS) for the main process and all descendant processes, including system WebView helpers. Shared pages can be counted in more than one process, so this is an estimate rather than a unique physical-memory figure; GPU/driver memory is excluded.";

/// Heuristic classification of system WebView helper processes across platforms.
pub fn is_webview_process(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.contains("webkitwebprocess")
        || lower.contains("webkitnetworkprocess")
        || lower.contains("webkitgpuprocess")
        || lower.contains("webkit.webcontent")
        || lower.contains("webkit.networking")
        || lower.contains("webkit.gpu")
        || lower.contains("msedgewebview2")
        || lower.contains("crwebview")
        || lower.contains("webview2")
        || lower.starts_with("wpe")
}

fn now_unix_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

/// Build a memory snapshot for `root_pid` and its descendants from a raw
/// process table. Pure function so it is unit-tested against synthetic tables.
pub fn build_snapshot(
    platform: &str,
    source: &str,
    root_pid: u32,
    raw_processes: &[RawProcess],
    root_found: bool,
) -> MemorySnapshot {
    let mut by_pid: HashMap<u32, &RawProcess> = HashMap::new();
    let mut children: HashMap<u32, Vec<u32>> = HashMap::new();
    for process in raw_processes {
        by_pid.insert(process.pid, process);
        if let Some(parent) = process.parent_pid {
            children.entry(parent).or_default().push(process.pid);
        }
    }

    let mut included: Vec<&RawProcess> = Vec::new();
    if root_found {
        let mut visited: HashSet<u32> = HashSet::new();
        let mut queue: VecDeque<u32> = VecDeque::new();
        queue.push_back(root_pid);
        visited.insert(root_pid);
        while let Some(pid) = queue.pop_front() {
            if let Some(process) = by_pid.get(&pid) {
                included.push(process);
                if let Some(kids) = children.get(&pid) {
                    let mut sorted_kids = kids.clone();
                    sorted_kids.sort_unstable();
                    for kid in sorted_kids {
                        if visited.insert(kid) {
                            queue.push_back(kid);
                        }
                    }
                }
            }
        }
    }
    included.sort_by_key(|process| process.pid);

    // A helper process is considered part of the WebView when its own name
    // matches, or when one of its ancestors in the included tree does.
    let included_pids: HashSet<u32> = included.iter().map(|process| process.pid).collect();
    let mut webview_pids: HashSet<u32> = HashSet::new();
    for process in &included {
        if is_webview_process(&process.name) {
            webview_pids.insert(process.pid);
        }
    }
    for process in &included {
        let mut cursor = process.parent_pid;
        let mut depth = 0;
        while let Some(parent) = cursor {
            if depth > 64 || !included_pids.contains(&parent) {
                break;
            }
            if webview_pids.contains(&parent) {
                webview_pids.insert(process.pid);
                break;
            }
            cursor = by_pid.get(&parent).and_then(|item| item.parent_pid);
            depth += 1;
        }
    }

    let mut total_bytes = 0u64;
    let mut main_bytes = 0u64;
    let mut child_bytes = 0u64;
    let mut webview_bytes = 0u64;
    let mut processes = Vec::with_capacity(included.len());
    for process in &included {
        let is_webview = webview_pids.contains(&process.pid);
        total_bytes = total_bytes.saturating_add(process.resident_bytes);
        if process.pid == root_pid {
            main_bytes = process.resident_bytes;
        } else {
            child_bytes = child_bytes.saturating_add(process.resident_bytes);
        }
        if is_webview {
            webview_bytes = webview_bytes.saturating_add(process.resident_bytes);
        }
        processes.push(ProcessMemory {
            pid: process.pid,
            parent_pid: process.parent_pid,
            name: process.name.clone(),
            resident_bytes: process.resident_bytes,
            is_webview,
        });
    }

    let available = root_found && !processes.is_empty();
    let mut notes = vec![RSS_NOTE.to_string()];
    if !root_found {
        notes.push(format!("Root process {root_pid} was not found in the process table."));
    } else if processes.len() == 1 {
        notes.push("No child processes were observed for the root process at measurement time.".to_string());
    }
    if available && webview_bytes == 0 {
        notes.push("No WebView helper process was matched; the WebView may run in-process or use a different process name on this platform.".to_string());
    }

    MemorySnapshot {
        platform: platform.to_string(),
        available,
        total_bytes,
        main_bytes,
        child_bytes,
        webview_bytes,
        process_count: processes.len(),
        processes,
        source: source.to_string(),
        measurement: "process-tree-rss".to_string(),
        measured_at_unix_ms: now_unix_ms(),
        notes,
    }
}

/// Parse `VmRSS` (in kB) from `/proc/<pid>/status`.
pub fn parse_proc_status_rss_bytes(content: &str) -> Option<u64> {
    for line in content.lines() {
        if let Some(rest) = line.strip_prefix("VmRSS:") {
            let mut parts = rest.split_whitespace();
            let value: u64 = parts.next()?.parse().ok()?;
            let unit = parts.next().unwrap_or("kB");
            let multiplier = match unit {
                "kB" | "KB" => 1024u64,
                "mB" | "MB" => 1024 * 1024,
                _ => 1024u64,
            };
            return Some(value.saturating_mul(multiplier));
        }
    }
    None
}

/// Parse `/proc/<pid>/stat`, carefully handling a `comm` that contains spaces or `)`.
pub fn parse_proc_stat(content: &str) -> Option<(u32, Option<u32>, String)> {
    let open = content.find('(')?;
    let close = content.rfind(')')?;
    if close <= open {
        return None;
    }
    let pid: u32 = content[..open].trim().parse().ok()?;
    let comm = content[open + 1..close].to_string();
    let rest = content.get(close + 1..)?.trim();
    let ppid_text = rest.split_whitespace().nth(1)?;
    let ppid: u32 = ppid_text.parse().ok()?;
    let parent_pid = if ppid == 0 { None } else { Some(ppid) };
    Some((pid, parent_pid, comm))
}

/// Read a synthetic or real `/proc`-shaped directory. Used in tests with a
/// temporary fixture root; production calls it with `/proc`.
pub fn read_linux_processes(proc_root: &Path) -> Vec<RawProcess> {
    let Ok(entries) = std::fs::read_dir(proc_root) else {
        return Vec::new();
    };
    let mut processes = Vec::new();
    for entry in entries.flatten() {
        let file_name = entry.file_name();
        let Some(pid_text) = file_name.to_str() else {
            continue;
        };
        let Ok(pid) = pid_text.parse::<u32>() else {
            continue;
        };
        let Ok(stat) = std::fs::read_to_string(entry.path().join("stat")) else {
            continue;
        };
        let Some((stat_pid, parent_pid, comm)) = parse_proc_stat(&stat) else {
            continue;
        };
        if stat_pid != pid {
            continue;
        }
        let resident_bytes = std::fs::read_to_string(entry.path().join("status"))
            .ok()
            .and_then(|status| parse_proc_status_rss_bytes(&status))
            .unwrap_or(0);
        processes.push(RawProcess {
            pid,
            parent_pid,
            name: comm,
            resident_bytes,
        });
    }
    processes.sort_by_key(|process| process.pid);
    processes
}

/// Parse `ps -axo pid=,ppid=,rss=,comm=` output.
pub fn parse_ps_output(content: &str) -> Vec<RawProcess> {
    let mut processes = Vec::new();
    for line in content.lines() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let mut parts = line.split_whitespace();
        let Some(pid) = parts.next().and_then(|value| value.parse::<u32>().ok()) else {
            continue;
        };
        let Some(ppid_text) = parts.next() else {
            continue;
        };
        let Ok(ppid) = ppid_text.parse::<u32>() else {
            continue;
        };
        let Some(rss_kb) = parts.next().and_then(|value| value.parse::<u64>().ok()) else {
            continue;
        };
        let name = parts.collect::<Vec<_>>().join(" ");
        if name.is_empty() {
            continue;
        }
        processes.push(RawProcess {
            pid,
            parent_pid: if ppid == 0 { None } else { Some(ppid) },
            name,
            resident_bytes: rss_kb.saturating_mul(1024),
        });
    }
    processes
}

/// Parse PowerShell `Get-CimInstance Win32_Process` JSON (single object or array).
pub fn parse_windows_process_json(content: &str) -> Vec<RawProcess> {
    let Ok(value) = serde_json::from_str::<serde_json::Value>(content.trim()) else {
        return Vec::new();
    };
    let items: Vec<&serde_json::Value> = match &value {
        serde_json::Value::Array(items) => items.iter().collect(),
        serde_json::Value::Object(_) => vec![&value],
        _ => return Vec::new(),
    };
    let mut processes = Vec::new();
    for item in items {
        let Some(pid) = item.get("ProcessId").and_then(json_u64).map(|value| value as u32) else {
            continue;
        };
        let parent_pid = item
            .get("ParentProcessId")
            .and_then(json_u64)
            .map(|value| value as u32)
            .filter(|value| *value != 0);
        let resident_bytes = item
            .get("WorkingSetSize")
            .and_then(json_u64)
            .unwrap_or(0);
        let name = item
            .get("Name")
            .and_then(serde_json::Value::as_str)
            .unwrap_or("unknown")
            .to_string();
        processes.push(RawProcess {
            pid,
            parent_pid,
            name,
            resident_bytes,
        });
    }
    processes.sort_by_key(|process| process.pid);
    processes
}

fn json_u64(value: &serde_json::Value) -> Option<u64> {
    value
        .as_u64()
        .or_else(|| value.as_i64().and_then(|n| u64::try_from(n).ok()))
        .or_else(|| value.as_str().and_then(|text| text.parse::<u64>().ok()))
}

#[allow(dead_code)]
fn fallback_snapshot(platform: &str, note: &str) -> MemorySnapshot {
    MemorySnapshot {
        platform: platform.to_string(),
        available: false,
        total_bytes: 0,
        main_bytes: 0,
        child_bytes: 0,
        webview_bytes: 0,
        process_count: 0,
        processes: Vec::new(),
        source: "unavailable".to_string(),
        measurement: "process-tree-rss".to_string(),
        measured_at_unix_ms: now_unix_ms(),
        notes: vec![RSS_NOTE.to_string(), note.to_string()],
    }
}

#[cfg(target_os = "linux")]
fn measure_platform(root_pid: u32) -> MemorySnapshot {
    let processes = read_linux_processes(Path::new("/proc"));
    let root_found = processes.iter().any(|process| process.pid == root_pid);
    build_snapshot("linux", "procfs", root_pid, &processes, root_found)
}

#[cfg(target_os = "macos")]
fn measure_platform(root_pid: u32) -> MemorySnapshot {
    let output = std::process::Command::new("ps")
        .args(["-axo", "pid=,ppid=,rss=,comm="])
        .output();
    match output {
        Ok(output) if output.status.success() => {
            let text = String::from_utf8_lossy(&output.stdout);
            let processes = parse_ps_output(&text);
            let root_found = processes.iter().any(|process| process.pid == root_pid);
            build_snapshot("macos", "ps", root_pid, &processes, root_found)
        }
        _ => fallback_snapshot("macos", "ps command failed; memory telemetry is unavailable."),
    }
}

#[cfg(target_os = "windows")]
fn measure_platform(root_pid: u32) -> MemorySnapshot {
    let script = "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,WorkingSetSize,Name | ConvertTo-Json -Compress";
    let output = std::process::Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .output();
    match output {
        Ok(output) if output.status.success() => {
            let text = String::from_utf8_lossy(&output.stdout);
            let processes = parse_windows_process_json(&text);
            let root_found = processes.iter().any(|process| process.pid == root_pid);
            build_snapshot("windows", "powershell-cim", root_pid, &processes, root_found)
        }
        _ => fallback_snapshot(
            "windows",
            "PowerShell process query failed; memory telemetry is unavailable.",
        ),
    }
}

#[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
fn measure_platform(_root_pid: u32) -> MemorySnapshot {
    fallback_snapshot(
        std::env::consts::OS,
        "Process-tree memory telemetry is not implemented for this target; use the WebView measurement fallback.",
    )
}

/// Measure total memory for the current process tree.
pub fn measure_process_tree(root_pid: u32) -> MemorySnapshot {
    measure_platform(root_pid)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn proc_stat_parser_handles_spaces_and_parens_in_command() {
        let stat = "4321 (WebKitWebProcess (web)) S 1234 4321 4321 0 -1 4194304 100 0 0 0 1 2 0 0 20 0 1 0 999 1000 100 0";
        let (pid, ppid, comm) = parse_proc_stat(stat).unwrap();
        assert_eq!(pid, 4321);
        assert_eq!(ppid, Some(1234));
        assert_eq!(comm, "WebKitWebProcess (web)");
    }

    #[test]
    fn proc_status_parser_reads_rss_kb() {
        let status = "Name:\tPageLM\nState:\tS (sleeping)\nVmRSS:\t  2048 kB\nThreads:\t4\n";
        assert_eq!(parse_proc_status_rss_bytes(status), Some(2 * 1024 * 1024));
    }

    #[test]
    fn process_tree_sums_main_and_webview_children() {
        let raw = vec![
            RawProcess { pid: 100, parent_pid: None, name: "pagelm-desktop".into(), resident_bytes: 40_000 },
            RawProcess { pid: 200, parent_pid: Some(100), name: "WebKitNetworkProcess".into(), resident_bytes: 10_000 },
            RawProcess { pid: 300, parent_pid: Some(100), name: "WebKitWebProcess".into(), resident_bytes: 80_000 },
            RawProcess { pid: 400, parent_pid: Some(300), name: "WebKitWebProcess".into(), resident_bytes: 5_000 },
            RawProcess { pid: 500, parent_pid: Some(100), name: "python3".into(), resident_bytes: 20_000 },
            RawProcess { pid: 900, parent_pid: None, name: "unrelated".into(), resident_bytes: 999_999 },
        ];
        let snapshot = build_snapshot("linux", "test", 100, &raw, true);
        assert!(snapshot.available);
        assert_eq!(snapshot.total_bytes, 155_000);
        assert_eq!(snapshot.main_bytes, 40_000);
        assert_eq!(snapshot.child_bytes, 115_000);
        assert_eq!(snapshot.webview_bytes, 95_000);
        assert_eq!(snapshot.process_count, 5);
        assert_eq!(snapshot.processes.iter().filter(|p| p.is_webview).count(), 3);
        assert!(snapshot.notes.iter().any(|note| note.contains("Shared pages")));
    }

    #[test]
    fn missing_root_produces_honest_unavailable_snapshot() {
        let raw = vec![RawProcess { pid: 1, parent_pid: None, name: "init".into(), resident_bytes: 10 }];
        let snapshot = build_snapshot("linux", "test", 4242, &raw, false);
        assert!(!snapshot.available);
        assert_eq!(snapshot.total_bytes, 0);
        assert_eq!(snapshot.process_count, 0);
        assert!(snapshot.notes.iter().any(|note| note.contains("4242")));
    }

    #[test]
    fn proc_fixture_walk_reads_parent_and_children() {
        let root = std::env::temp_dir().join(format!(
            "pagelm-proc-fixture-{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        for (pid, ppid, name, rss_kb) in [
            ("100", "0", "pagelm-desktop", "40000"),
            ("200", "100", "WebKitWebProcess", "80000"),
        ] {
            let dir = root.join(pid);
            fs::create_dir_all(&dir).unwrap();
            fs::write(
                dir.join("stat"),
                format!("{pid} ({name}) S {ppid} 0 0 0 0 0 0 0 0 0 0 0 0 20 0 1 0 1 0 0"),
            )
            .unwrap();
            fs::write(
                dir.join("status"),
                format!("Name:\t{name}\nVmRSS:\t{rss_kb} kB\n"),
            )
            .unwrap();
        }
        let processes = read_linux_processes(&root);
        assert_eq!(processes.len(), 2);
        let snapshot = build_snapshot("linux", "procfs-fixture", 100, &processes, true);
        assert_eq!(snapshot.total_bytes, (40_000 + 80_000) * 1024);
        assert_eq!(snapshot.webview_bytes, 80_000 * 1024);
        fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn ps_and_windows_parsers_normalize_process_tables() {
        let ps = "  100     1  4096 /usr/bin/pagelm\n  200   100 10240 /usr/libexec/webkit2gtk-4.1/WebKitWebProcess\n";
        let parsed = parse_ps_output(ps);
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[1].parent_pid, Some(100));
        assert_eq!(parsed[1].resident_bytes, 10240 * 1024);
        assert!(is_webview_process(&parsed[1].name));

        let json = r#"[
          {"ProcessId": 100, "ParentProcessId": 1, "WorkingSetSize": 4096, "Name": "pagelm.exe"},
          {"ProcessId": 200, "ParentProcessId": 100, "WorkingSetSize": 10485760, "Name": "msedgewebview2.exe"}
        ]"#;
        let parsed = parse_windows_process_json(json);
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[1].parent_pid, Some(100));
        assert!(is_webview_process(&parsed[1].name));
    }

    #[test]
    fn current_process_measurement_is_structured() {
        let snapshot = measure_process_tree(std::process::id());
        assert_eq!(snapshot.measurement, "process-tree-rss");
        assert!(!snapshot.notes.is_empty());
        assert_eq!(snapshot.total_bytes, snapshot.main_bytes + snapshot.child_bytes);
        if cfg!(target_os = "linux") {
            assert!(snapshot.available);
            assert!(snapshot.main_bytes > 0);
        }
    }
}
