{ config, lib, pkgs, ... }:
let
  enabled = config.mars.storage.enable && builtins.elem "volume1" config.mars.storage.writableVolumes;

  jellyfinLibraries = [
    { name = "Family Movies"; type = "movies"; path = "/volume1/media/family/videos/movies"; family = true; }
    { name = "Family Shows"; type = "tvshows"; path = "/volume1/media/family/videos/shows"; family = true; }
    { name = "Family Home"; type = "homevideos"; path = "/volume1/media/family/videos/home"; family = true; }
    { name = "Personal Movies"; type = "movies"; path = "/volume1/media/personal/videos/movies"; family = false; }
    { name = "Personal Shows"; type = "tvshows"; path = "/volume1/media/personal/videos/shows"; family = false; }
    { name = "Personal Clips"; type = "homevideos"; path = "/volume1/media/personal/videos/clips"; family = false; }
  ];

  immichLibraries = {
    admin = [
      { name = "Personal Photos"; path = "/volume1/media/personal/photos"; }
      { name = "Family Photos"; path = "/volume1/media/family/photos"; }
    ];
    family = [
      { name = "Family Photos"; path = "/volume1/media/family/photos"; }
    ];
  };

  komgaLibraries = [
    { name = "Family Comics"; path = "/volume1/media/family/comics"; family = true; }
    { name = "Personal Comics"; path = "/volume1/media/personal/comics"; family = false; }
  ];

  specFile = pkgs.writeText "mars-media-provision-spec.json" (builtins.toJSON {
    jellyfin = jellyfinLibraries;
    immich = immichLibraries;
    komga = komgaLibraries;
  });

  provisionScript = pkgs.writeScript "mars-provision-media.py" ''
    #!${pkgs.python3}/bin/python3
    import base64
    import json
    import sys
    import time
    import urllib.error
    import urllib.parse
    import urllib.request

    SPEC_PATH = sys.argv[1]
    SECRETS_PATH = sys.argv[2]

    with open(SPEC_PATH, "r", encoding="utf-8") as f:
      SPEC = json.load(f)
    with open(SECRETS_PATH, "r", encoding="utf-8") as f:
      SECRETS = json.load(f)


    def req(method, url, *, body=None, headers=None, timeout=15):
      hdrs = dict(headers or {})
      data = None
      if body is not None:
        data = json.dumps(body).encode("utf-8")
        hdrs.setdefault("Content-Type", "application/json")
      request = urllib.request.Request(url, data=data, headers=hdrs, method=method)
      try:
        with urllib.request.urlopen(request, timeout=timeout) as resp:
          raw = resp.read().decode("utf-8")
          return resp.status, (json.loads(raw) if raw.strip() else None)
      except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"{method} {url} -> HTTP {e.code}: {raw}") from e


    def wait_ready(name, url, check_fn, timeout=120):
      deadline = time.time() + timeout
      last_err = None
      while time.time() < deadline:
        try:
          status, data = req("GET", url, timeout=5)
          if check_fn(status, data):
            return data
        except Exception as e:
          last_err = e
        time.sleep(2)
      raise RuntimeError(f"Timed out waiting for {name} at {url}: {last_err}")


    def provision_jellyfin():
      base = "http://127.0.0.1:8096"
      admin = SECRETS["jellyfin"]["admin"]
      family = SECRETS["jellyfin"]["family"]
      auth_header = 'MediaBrowser Client="mars-provision", Device="mars", DeviceId="mars-provision", Version="1.0.0"'

      info = wait_ready("Jellyfin", f"{base}/System/Info/Public", lambda s, d: s == 200 and isinstance(d, dict))
      if not info.get("StartupWizardCompleted", False):
        req("POST", f"{base}/Startup/Configuration", body={
          "UICulture": "ja",
          "MetadataCountryCode": "JP",
          "PreferredMetadataLanguage": "ja",
        })
        req("GET", f"{base}/Startup/User")
        req("POST", f"{base}/Startup/User", body={
          "Name": admin["username"],
          "Password": admin["password"],
        })
        req("POST", f"{base}/Startup/RemoteAccess", body={
          "EnableRemoteAccess": True,
          "EnableAutomaticPortMapping": False,
        })
        req("POST", f"{base}/Startup/Complete")
        print("Jellyfin: completed initial startup wizard")

      _, login = req(
        "POST",
        f"{base}/Users/AuthenticateByName",
        body={"Username": admin["username"], "Pw": admin["password"]},
        headers={"Authorization": auth_header},
      )
      token = login["AccessToken"]
      hdrs = {"Authorization": f'{auth_header}, Token="{token}"'}

      _, users = req("GET", f"{base}/Users", headers=hdrs)
      family_user = next((u for u in users if u.get("Name") == family["username"]), None)
      if family_user is None:
        _, family_user = req(
          "POST",
          f"{base}/Users/New",
          body={"Name": family["username"], "Password": family["password"]},
          headers=hdrs,
        )
        print(f"Jellyfin: created user {family['username']}")

      _, folders = req("GET", f"{base}/Library/VirtualFolders", headers=hdrs)
      existing_names = {f.get("Name") for f in (folders or [])}
      for lib in SPEC["jellyfin"]:
        if lib["name"] not in existing_names:
          qs = urllib.parse.urlencode({
            "name": lib["name"],
            "collectionType": lib["type"],
            "refreshLibrary": "false",
          })
          req(
            "POST",
            f"{base}/Library/VirtualFolders?{qs}",
            body={"LibraryOptions": {"PathInfos": [{"Path": lib["path"]}]}},
            headers=hdrs,
          )
          print(f"Jellyfin: created library {lib['name']} -> {lib['path']}")

      _, folders = req("GET", f"{base}/Library/VirtualFolders", headers=hdrs)
      family_lib_names = {lib["name"] for lib in SPEC["jellyfin"] if lib["family"]}
      family_folder_ids = sorted(
        f["ItemId"] for f in (folders or []) if f.get("Name") in family_lib_names and f.get("ItemId")
      )

      _, fresh_family = req("GET", f"{base}/Users/{family_user['Id']}", headers=hdrs)
      policy = dict(fresh_family["Policy"])
      policy["IsAdministrator"] = False
      policy["EnableAllFolders"] = False
      policy["EnabledFolders"] = family_folder_ids
      req("POST", f"{base}/Users/{family_user['Id']}/Policy", body=policy, headers=hdrs)
      print(f"Jellyfin: synced family library permissions ({len(family_folder_ids)} libraries)")


    def provision_immich():
      base = "http://127.0.0.1:2283"
      admin = SECRETS["immich"]["admin"]
      family = SECRETS["immich"]["family"]

      wait_ready("Immich", f"{base}/api/server/ping", lambda s, d: s == 200 and isinstance(d, dict) and d.get("res") == "pong")
      _, cfg = req("GET", f"{base}/api/server/config")
      if not cfg.get("isInitialized", False):
        req("POST", f"{base}/api/auth/admin-sign-up", body={
          "email": admin["username"],
          "password": admin["password"],
          "name": "kentrino",
        })
        print("Immich: created initial admin user")

      _, admin_login = req("POST", f"{base}/api/auth/login", body={
        "email": admin["username"],
        "password": admin["password"],
      })
      admin_hdrs = {"Authorization": f"Bearer {admin_login['accessToken']}"}

      _, users = req("GET", f"{base}/api/admin/users", headers=admin_hdrs)
      if not any(u.get("email") == family["username"] for u in (users or [])):
        req("POST", f"{base}/api/admin/users", body={
          "email": family["username"],
          "password": family["password"],
          "name": "family",
          "shouldChangePassword": False,
        }, headers=admin_hdrs)
        print(f"Immich: created user {family['username']}")
        _, users = req("GET", f"{base}/api/admin/users", headers=admin_hdrs)

      user_ids = {u.get("email"): u.get("id") for u in (users or [])}
      _, libs = req("GET", f"{base}/api/libraries", headers=admin_hdrs)
      for role, cred in [("admin", admin), ("family", family)]:
        owner_id = user_ids[cred["username"]]
        existing_paths = {
          p
          for lib in (libs or [])
          if lib.get("ownerId") == owner_id
          for p in (lib.get("importPaths") or [])
        }
        for spec in SPEC["immich"][role]:
          if spec["path"] not in existing_paths:
            req("POST", f"{base}/api/libraries", body={
              "ownerId": owner_id,
              "name": spec["name"],
              "importPaths": [spec["path"]],
            }, headers=admin_hdrs)
            print(f"Immich ({role}): created external library {spec['name']} -> {spec['path']}")


    def provision_komga():
      base = "http://127.0.0.1:25600"
      admin = SECRETS["komga"]["admin"]
      family = SECRETS["komga"]["family"]

      claim = wait_ready("Komga", f"{base}/api/v1/claim", lambda s, d: s == 200 and isinstance(d, dict))
      if not claim.get("isClaimed", False):
        req("POST", f"{base}/api/v1/claim", headers={
          "X-Komga-Email": admin["username"],
          "X-Komga-Password": admin["password"],
        })
        print("Komga: claimed server with initial admin user")

      basic = base64.b64encode(f"{admin['username']}:{admin['password']}".encode("utf-8")).decode("ascii")
      hdrs = {"Authorization": f"Basic {basic}"}

      _, libs = req("GET", f"{base}/api/v1/libraries", headers=hdrs)
      existing_roots = {l.get("root"): l for l in (libs or [])}
      for spec in SPEC["komga"]:
        if spec["path"] not in existing_roots:
          req("POST", f"{base}/api/v1/libraries", body={
            "name": spec["name"],
            "root": spec["path"],
            "importComicInfoBook": True,
            "importComicInfoSeries": True,
            "importComicInfoCollection": True,
            "importComicInfoReadList": True,
            "importComicInfoSeriesAppendVolume": True,
            "importEpubBook": True,
            "importEpubSeries": True,
            "importMylarSeries": False,
            "importLocalArtwork": True,
            "importBarcodeIsbn": True,
            "scanForceModifiedTime": False,
            "scanInterval": "EVERY_6H",
            "scanOnStartup": False,
            "scanCbx": True,
            "scanPdf": True,
            "scanEpub": True,
            "scanDirectoryExclusions": ["#recycle", "@eaDir", "@Recycle"],
            "repairExtensions": False,
            "convertCbz": False,
            "emptyTrashAfterScan": False,
            "seriesCover": "FIRST",
            "hashFiles": True,
            "hashPages": False,
            "analyzeDimensions": True,
            "oneshotsDirectory": "",
          }, headers=hdrs)
          print(f"Komga: created library {spec['name']} -> {spec['path']}")

      _, libs = req("GET", f"{base}/api/v1/libraries", headers=hdrs)
      family_roots = {spec["path"] for spec in SPEC["komga"] if spec["family"]}
      family_lib_ids = sorted(l["id"] for l in (libs or []) if l.get("root") in family_roots)

      _, users = req("GET", f"{base}/api/v2/users", headers=hdrs)
      family_user = next((u for u in (users or []) if u.get("email") == family["username"]), None)
      if family_user is None:
        _, family_user = req("POST", f"{base}/api/v2/users", body={
          "email": family["username"],
          "password": family["password"],
          "roles": [],
        }, headers=hdrs)
        print(f"Komga: created user {family['username']}")

      req("PATCH", f"{base}/api/v2/users/{family_user['id']}", body={
        "sharedLibraries": {
          "all": False,
          "libraryIds": family_lib_ids,
        },
      }, headers=hdrs)
      print(f"Komga: synced family library permissions ({len(family_lib_ids)} libraries)")


    provision_jellyfin()
    provision_immich()
    provision_komga()
  '';
in
{
  sops.secrets.media-provision = {
    sopsFile = ../../hosts/mars/media-provision.sops.json;
    format = "binary";
    mode = "0400";
  };

  systemd.services.mars-provision-media = lib.mkIf enabled {
    description = "Idempotently provision Jellyfin, Immich, and Komga users and libraries";
    wantedBy = [ "multi-user.target" ];
    requires = [ "sops-install-secrets.service" "mars-media-dirs.service" ];
    after = [
      "sops-install-secrets.service"
      "mars-media-dirs.service"
      "jellyfin.service"
      "immich-server.service"
      "komga.service"
    ];
    serviceConfig = {
      Type = "oneshot";
      RemainAfterExit = true;
      ExecStart = "${provisionScript} ${specFile} ${config.sops.secrets.media-provision.path}";
    };
  };
}
