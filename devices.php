<?php
// Legacy Controller Proxy - main page (rendered inside FPP's UI by plugin.php)
$flpStatic = 'plugin.php?plugin=fpp-legacy-proxy&nopage=1&file=static/';
// FPP tells browsers to cache JS/CSS for a year, so stamp each URL with the file's
// modification time (as FPP does with ?ref=): an update then always loads fresh files.
$flpV = function ($f) { return '&v=' . @filemtime(__DIR__ . '/static/' . $f); };
?>
<link rel="stylesheet" href="<?= $flpStatic ?>dashboard.css<?= $flpV('dashboard.css') ?>">

<div id="flp" class="container-fluid flp">
  <div class="flp-tabs" role="tablist">
    <button type="button" role="tab" class="flp-tab" id="flpTabLaunch" aria-controls="flpLaunchPane" aria-selected="true"><i class="fas fa-th-list"></i> Devices</button>
    <button type="button" role="tab" class="flp-tab" id="flpTabConfig" aria-controls="flpConfigPane" aria-selected="false"><i class="fas fa-cog"></i> Configure</button>
  </div>

  <!-- launcher: the default tab -->
  <div id="flpLaunchPane" role="tabpanel" aria-labelledby="flpTabLaunch">
    <div class="backdrop">
      <div class="flp-list-head">
        <input type="search" class="form-control flp-filter" id="flpFilter" placeholder="Filter by name or IP" aria-label="Filter devices">
        <button type="button" class="buttons btn-sm" id="flpRefresh2" title="Refresh list"><i class="fas fa-sync"></i></button>
      </div>
      <div id="flpLaunch" class="flp-launch" aria-live="polite"><div class="flp-empty">Loading…</div></div>
    </div>
  </div>

  <div id="flpConfigPane" role="tabpanel" aria-labelledby="flpTabConfig" hidden>
  <div class="flp-head">
    <div>
      <div class="flp-sub">Modern, phone-friendly pages for older E1.31 / sACN controllers, and one place to open every controller FPP knows about. Settings are sent to each controller exactly as its own page would send them.</div>
    </div>
    <button type="button" class="buttons btn-success flp-add-btn" id="flpAddBtn"><i class="fas fa-plus"></i> Add device</button>
  </div>

  <div id="flpStorageWarn" class="alert alert-danger hidden" role="alert">
    The plugin can't write to its data folder (<code id="flpStoragePath"></code>), so devices can't be saved.
    Reinstall the plugin from the Plugin Manager, or run <code>scripts/fpp_install.sh</code> from the plugin folder.
  </div>

  <!-- add / edit form -->
  <div class="backdrop flp-form hidden" id="flpForm">
    <h3 id="flpFormTitle">Add device</h3>
    <form id="flpDeviceForm" autocomplete="off">
      <input type="hidden" id="flpId">
      <input type="hidden" id="flpKind" value="manual">
      <div class="flp-grid">
        <label class="flp-field"><span>Name</span>
          <input type="text" class="form-control" id="flpName" maxlength="64" placeholder="e.g. Garage bridge"></label>
        <label class="flp-field" id="flpHostField"><span>IP address or host name</span>
          <input type="text" class="form-control" id="flpHost" maxlength="253" placeholder="192.168.1.50" inputmode="url" required></label>
        <label class="flp-field flp-port" id="flpPortField"><span>Port</span>
          <input type="number" class="form-control" id="flpPort" min="1" max="65535" placeholder="80"></label>
        <label class="flp-field" id="flpOpenField"><span>Open with</span>
          <select class="form-control" id="flpOpen">
            <option value="plugin">This plugin (modern page)</option>
            <option value="fpp">FPP proxy</option>
            <option value="direct">Direct link</option>
          </select></label>
        <label class="flp-field flp-wide" id="flpNotesField"><span>Notes (optional)</span>
          <input type="text" class="form-control" id="flpNotes" maxlength="200" placeholder="e.g. Model E681, roof line"></label>
      </div>
      <div class="flp-actions">
        <button type="submit" class="buttons btn-success" id="flpSave">Save</button>
        <button type="button" class="buttons" id="flpCancel">Cancel</button>
      </div>
    </form>
  </div>

  <!-- device list -->
  <div class="backdrop">
    <div class="flp-list-head">
      <h3>Devices</h3>
      <button type="button" class="buttons btn-sm" id="flpRefresh" title="Refresh list and status"><i class="fas fa-sync"></i></button>
    </div>
    <div id="flpList" class="flp-list" aria-live="polite"><div class="flp-empty">Loading…</div></div>
    <details id="flpHiddenWrap" class="flp-hidden-wrap hidden">
      <summary>Hidden devices (<span id="flpHiddenCount">0</span>)</summary>
      <div id="flpHiddenList" class="flp-list"></div>
    </details>
  </div>

  <!-- settings: FPP plugin settings (config/plugin.fpp-legacy-proxy) via FPP's PrintSetting* helpers -->
  <div class="backdrop">
    <h3>Settings</h3>
    <div class="row flp-setting">
      <div class="col-md-5 col-lg-4"><b>Include devices from FPP's <a href="proxies.php">Proxy Settings</a></b></div>
      <div class="col-md">
        <?php PrintSettingCheckbox("Include devices from FPP's Proxy Settings", "includeFppProxies", 0, 0, "1", "0",
            "fpp-legacy-proxy", "fpplegacyproxySettingChanged", "1"); ?>
        <span class="flp-note">(<span id="flpFppCount">0</span> found)</span>
      </div>
    </div>
    <div class="row flp-setting">
      <div class="col-md-5 col-lg-4"><b>Include devices FPP has discovered</b> (<a href="multisync.php">FPP Systems</a>)</div>
      <div class="col-md">
        <?php PrintSettingCheckbox("Include devices FPP has discovered", "includeDiscovered", 0, 0, "1", "0",
            "fpp-legacy-proxy", "fpplegacyproxySettingChanged", "0"); ?>
        <span class="flp-note">(<span id="flpDiscCount">0</span> found)</span>
      </div>
    </div>
    <div class="row flp-setting">
      <div class="col-md-5 col-lg-4"><b>Default view</b></div>
      <div class="col-md">
        <?php PrintSettingSelect("Default view", "defaultView", 0, 0, "modern",
            array("Modern" => "modern", "Classic" => "classic"),
            "fpp-legacy-proxy", "fpplegacyproxySettingChanged"); ?>
      </div>
    </div>
    <div class="row flp-setting">
      <div class="col-md-5 col-lg-4"><b>Device response timeout</b></div>
      <div class="col-md">
        <?php /* for type=number FPP uses $maxlength as max and $size as min */
            PrintSettingTextSaved("readTimeout", 0, 0, 120, 2, "fpp-legacy-proxy", "20",
            "fpplegacyproxySettingChanged", "", "number"); ?> seconds
      </div>
    </div>
    <div class="flp-note"><b>Modern</b> redraws each device page for phones and desktops and falls back to Classic automatically if a page can't be redrawn. <b>Classic</b> shows the device's own page, tidied up. Each device can be switched between Modern and Classic from its own page (⋯ menu). Only devices listed here can be reached through this plugin.<br>
      <b>Open with</b> (per device, under Edit or Rename): <b>This plugin</b> shows the modern page; <b>FPP proxy</b> opens the device's own page through FPP (it must be in FPP's Proxy Settings); <b>Direct link</b> opens <code>http://device/</code> in a new tab. Discovered SanDevices and DIYLEDExpress controllers open in this plugin; other discovered devices use a direct link.</div>
  </div>
  </div>
</div>

<script src="<?= $flpStatic ?>dashboard.js<?= $flpV('dashboard.js') ?>"></script>
