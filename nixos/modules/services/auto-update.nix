{
  config,
  lib,
  pkgs,
  ...
}:
let
  trustedUpdateKeys = ./trusted-update-keys.asc;

  marsNotify = pkgs.writeShellApplication {
    name = "mars-notify";
    runtimeInputs = [
      pkgs.coreutils
      pkgs.curl
    ];
    text = ''
      title="mars"
      priority="default"
      tags=""
      message=""

      while [[ $# -gt 0 ]]; do
        case "$1" in
          -t|--title)
            title="$2"
            shift 2
            ;;
          -p|--priority)
            priority="$2"
            shift 2
            ;;
          --tags)
            tags="$2"
            shift 2
            ;;
          -m|--message)
            message="$2"
            shift 2
            ;;
          --)
            shift
            break
            ;;
          -*)
            echo "Unknown option: $1" >&2
            exit 2
            ;;
          *)
            if [[ -z "$message" ]]; then
              message="$1"
            else
              message="$message $1"
            fi
            shift
            ;;
        esac
      done

      if [[ -z "$message" && ! -t 0 ]]; then
        message="$(cat)"
      fi

      topic_file="${config.sops.secrets.ntfy-alert.path}"
      if [[ ! -r "$topic_file" ]]; then
        echo "ntfy alert topic secret not readable: $topic_file" >&2
        exit 1
      fi

      topic="$(tr -d '[:space:]' < "$topic_file")"
      if [[ -z "$topic" ]]; then
        echo "ntfy alert topic is empty" >&2
        exit 1
      fi

      curl_args=(
        -fs
        --connect-timeout 10
        --max-time 20
        -X POST
        -H "Title: $title"
        -H "Priority: $priority"
        --data-binary "$message"
      )
      if [[ -n "$tags" ]]; then
        curl_args+=(-H "Tags: $tags")
      fi

      if ! printf 'url = "https://ntfy.sh/%s"\n' "$topic" | curl "''${curl_args[@]}" -K - >/dev/null; then
        echo "Failed to send ntfy notification" >&2
        exit 1
      fi
    '';
  };

  marsUpdateListener = pkgs.writeShellApplication {
    name = "mars-update-listener";
    runtimeInputs = [
      pkgs.coreutils
      pkgs.curl
      pkgs.jq
      pkgs.systemd
    ];
    text = ''
      topic_file="${config.sops.secrets.ntfy-trigger.path}"
      if [[ ! -r "$topic_file" ]]; then
        echo "ntfy trigger topic secret not readable: $topic_file" >&2
        exit 1
      fi

      topic="$(tr -d '[:space:]' < "$topic_file")"
      if [[ -z "$topic" ]]; then
        echo "ntfy trigger topic is empty" >&2
        exit 1
      fi

      printf 'url = "https://ntfy.sh/%s/sse"\n' "$topic" \
        | curl -s -N --no-buffer --connect-timeout 15 --max-time 3600 -K - \
        | while IFS= read -r line; do
            case "$line" in
              data:*)
                payload="''${line#data:}"
                event="$(printf '%s' "$payload" | jq -r '.event // empty' 2>/dev/null || true)"
                if [[ "$event" == "message" ]]; then
                  echo "Received update trigger; starting mars-auto-update.service"
                  systemctl start --no-block mars-auto-update.service || true
                fi
                ;;
            esac
          done
    '';
  };

  marsAutoUpdate = pkgs.writeShellApplication {
    name = "mars-auto-update";
    runtimeInputs = [
      config.nix.package
      config.system.build.nixos-rebuild
      pkgs.coreutils
      pkgs.gawk
      pkgs.git
      pkgs.gnugrep
      pkgs.gnupg
      pkgs.gnutar
      pkgs.systemd
      marsNotify
    ];
    text = ''
      state_dir="/var/lib/mars-auto-update"
      repo_dir="''${state_dir}/repo"
      repo_url="https://github.com/kentrino/ugreen-nas-nixos.git"
      allowed_fpr_1="2272AF35228F6A2C0927CA05FF3C6C082E30E2A0"
      allowed_fpr_2="968479A1AFF927E37D1A566BB5690EEEBB952194"

      now="$(date +%s)"
      if [[ "''${MARS_UPDATE_FORCE:-0}" != "1" && -f "''${state_dir}/last-attempt" ]]; then
        last_attempt="$(tr -d '[:space:]' < "''${state_dir}/last-attempt" 2>/dev/null || echo 0)"
        if [[ "$last_attempt" =~ ^[0-9]+$ ]] && (( now - last_attempt < 300 )); then
          echo "Cooldown active ($(( now - last_attempt ))s < 300s); skipping."
          exit 0
        fi
      fi
      printf '%s\n' "$now" > "''${state_dir}/last-attempt"

      remote_sha="$(git ls-remote --heads "$repo_url" refs/heads/main | awk 'NR==1 { print $1 }')"
      if [[ -z "$remote_sha" ]]; then
        echo "Failed to resolve refs/heads/main from ''${repo_url}" >&2
        exit 1
      fi

      for marker in last-applied-sha last-manual-sha last-failed-sha; do
        if [[ -f "''${state_dir}/''${marker}" ]]; then
          recorded="$(tr -d '[:space:]' < "''${state_dir}/''${marker}")"
          if [[ "$recorded" == "$remote_sha" ]]; then
            echo "Remote SHA ''${remote_sha} already recorded in ''${marker}; skipping."
            exit 0
          fi
        fi
      done

      if [[ ! -d "''${repo_dir}/.git" ]]; then
        rm -rf "$repo_dir"
        git init "$repo_dir"
        git -C "$repo_dir" remote add origin "$repo_url"
      fi

      git -C "$repo_dir" fetch --no-tags origin main
      fetched_sha="$(git -C "$repo_dir" rev-parse FETCH_HEAD)"
      short_sha="$(git -C "$repo_dir" rev-parse --short FETCH_HEAD)"
      subject="$(git -C "$repo_dir" log -1 --format=%s FETCH_HEAD)"

      work_tmp="$(mktemp -d)"
      trap 'rm -rf "$work_tmp"' EXIT

      gnupg_home="''${work_tmp}/gnupg"
      mkdir -p "$gnupg_home"
      chmod 700 "$gnupg_home"
      printf 'trust-model always\n' > "''${gnupg_home}/gpg.conf"
      GNUPGHOME="$gnupg_home" gpg --batch --quiet --import "${trustedUpdateKeys}"

      verify_ok=0
      if verify_out="$(GNUPGHOME="$gnupg_home" git -C "$repo_dir" -c gpg.program=gpg verify-commit --raw FETCH_HEAD 2>&1)"; then
        primary_fpr="$(printf '%s\n' "$verify_out" | awk '$1 == "[GNUPG:]" && $2 == "VALIDSIG" { print ($12 != "" ? $12 : $3); exit }')"
        if [[ "$primary_fpr" == "$allowed_fpr_1" || "$primary_fpr" == "$allowed_fpr_2" ]]; then
          verify_ok=1
        fi
      fi

      if [[ "$verify_ok" -ne 1 ]]; then
        printf '%s\n' "$fetched_sha" > "''${state_dir}/last-failed-sha"
        mars-notify \
          --title "mars: update signature verification failed" \
          --priority high \
          --tags "rotating_light" \
          --message "Commit ''${short_sha} (''${subject}) failed GPG signature verification against trusted update keys. No changes were applied."
        echo "Signature verification failed for ''${fetched_sha}" >&2
        exit 1
      fi

      base_ref=""
      if [[ -f "''${state_dir}/last-applied-sha" ]]; then
        candidate="$(tr -d '[:space:]' < "''${state_dir}/last-applied-sha")"
        if [[ -n "$candidate" ]] && git -C "$repo_dir" cat-file -e "''${candidate}^{commit}" 2>/dev/null; then
          base_ref="$candidate"
        fi
      fi
      if [[ -z "$base_ref" ]] && git -C "$repo_dir" rev-parse --verify --quiet FETCH_HEAD~1 >/dev/null; then
        base_ref="FETCH_HEAD~1"
      fi

      if [[ -z "$base_ref" ]]; then
        printf '%s\n' "$fetched_sha" > "''${state_dir}/last-manual-sha"
        mars-notify \
          --title "mars: manual update required" \
          --priority default \
          --tags "warning" \
          --message "Commit ''${short_sha} (''${subject}) has no base commit to diff against. Please review and apply manually."
        exit 0
      fi

      changed_files="$(git -C "$repo_dir" diff --no-renames --name-only "''${base_ref}..FETCH_HEAD")"
      if ! printf '%s\n' "$changed_files" | grep -q '^nixos/'; then
        printf '%s\n' "$fetched_sha" > "''${state_dir}/last-applied-sha"
        echo "No files under nixos/ changed in ''${base_ref}..''${short_sha}; skipping build."
        exit 0
      fi

      sensitive_files=()
      while IFS= read -r file; do
        [[ -z "$file" ]] && continue
        case "$file" in
          nixos/modules/networking/* \
          | nixos/modules/services/access.nix \
          | nixos/modules/storage/* \
          | nixos/hosts/mars/disk.nix \
          | nixos/hosts/mars/storage.local.json \
          | nixos/flake.nix \
          | nixos/hosts/mars/default.nix \
          | nixos/modules/services/auto-update.nix \
          | nixos/modules/services/trusted-update-keys.asc)
            sensitive_files+=("$file")
            ;;
        esac
      done <<< "$changed_files"

      if (( ''${#sensitive_files[@]} > 0 )); then
        printf '%s\n' "$fetched_sha" > "''${state_dir}/last-manual-sha"
        sensitive_list="$(printf '%s\n' "''${sensitive_files[@]}")"
        mars-notify \
          --title "mars: manual update required" \
          --priority default \
          --tags "warning" \
          --message "Commit ''${short_sha} (''${subject}) modifies sensitive paths and was not auto-applied:
      ''${sensitive_list}"
        echo "Sensitive paths changed; manual update required for ''${short_sha}"
        exit 0
      fi

      build_dir="''${work_tmp}/build"
      mkdir -p "$build_dir"
      git -C "$repo_dir" archive FETCH_HEAD | tar -x -C "$build_dir"

      if [[ ! -f /etc/nixos/hosts/mars/os-device.local ]]; then
        printf '%s\n' "$fetched_sha" > "''${state_dir}/last-failed-sha"
        mars-notify \
          --title "mars: auto-update failed" \
          --priority high \
          --tags "x" \
          --message "Commit ''${short_sha} (''${subject}) could not be built: /etc/nixos/hosts/mars/os-device.local is missing."
        echo "Missing /etc/nixos/hosts/mars/os-device.local" >&2
        exit 1
      fi
      cp /etc/nixos/hosts/mars/os-device.local "''${build_dir}/nixos/hosts/mars/os-device.local"

      build_log="''${work_tmp}/build.log"
      if nixos-rebuild boot --flake "path:''${build_dir}/nixos#mars" >"$build_log" 2>&1; then
        printf '%s\n' "$fetched_sha" > "''${state_dir}/last-applied-sha"
        mars-notify \
          --title "mars: update ready for next boot" \
          --priority default \
          --tags "white_check_mark" \
          --message "Commit ''${short_sha} (''${subject}) was verified and registered via nixos-rebuild boot. Manual reboot is required to activate."
        echo "Registered ''${short_sha} for next boot."
      else
        printf '%s\n' "$fetched_sha" > "''${state_dir}/last-failed-sha"
        err_tail="$(tail -n 20 "$build_log" 2>/dev/null || true)"
        mars-notify \
          --title "mars: auto-update build failed" \
          --priority high \
          --tags "x" \
          --message "Commit ''${short_sha} (''${subject}) failed nixos-rebuild boot:
      ''${err_tail}"
        cat "$build_log" >&2
        exit 1
      fi
    '';
  };
in
{
  sops.secrets = {
    ntfy-trigger = {
      sopsFile = ../../hosts/mars/ntfy-trigger.sops.json;
      format = "binary";
      mode = "0400";
    };

    ntfy-alert = {
      sopsFile = ../../hosts/mars/ntfy-alert.sops.json;
      format = "binary";
      mode = "0400";
    };
  };

  environment.systemPackages = [ marsNotify ];

  systemd = {
    services = {
      mars-update-listener = {
        description = "Listen for mars auto-update triggers via ntfy.sh SSE";
        after = [
          "network-online.target"
          "sops-install-secrets.service"
        ];
        wants = [ "network-online.target" ];
        wantedBy = [ "multi-user.target" ];
        serviceConfig = {
          Type = "simple";
          Restart = "always";
          RestartSec = "15s";
          ExecStart = lib.getExe marsUpdateListener;
        };
      };

      mars-auto-update = {
        description = "Verify and stage signed NixOS updates for mars";
        after = [
          "network-online.target"
          "sops-install-secrets.service"
        ];
        wants = [ "network-online.target" ];
        serviceConfig = {
          Type = "oneshot";
          StateDirectory = "mars-auto-update";
          StateDirectoryMode = "0700";
          ExecStart = lib.getExe marsAutoUpdate;
        };
      };
    };

    timers.mars-auto-update = {
      description = "Daily fallback timer for mars auto-update";
      wantedBy = [ "timers.target" ];
      timerConfig = {
        OnCalendar = "04:30";
        RandomizedDelaySec = "30m";
        Persistent = true;
      };
    };
  };
}
