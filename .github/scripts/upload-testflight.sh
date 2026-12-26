#!/usr/bin/env bash
set -euo pipefail
umask 077

export SIGNING_DIR PROFILE_NAME KEYCHAIN_PATH KEYCHAIN_PASSWORD
SIGNING_DIR=$(mktemp -d "$RUNNER_TEMP/callpilot-signing.XXXXXX")
PROFILE_NAME="CallPilot TestFlight $GITHUB_RUN_ID"
KEYCHAIN_PATH="$SIGNING_DIR/callpilot-testflight.keychain"
KEYCHAIN_PASSWORD=$(openssl rand -hex 24)
echo "::add-mask::$KEYCHAIN_PASSWORD"
cleanup() {
    security delete-keychain "$KEYCHAIN_PATH-db" >/dev/null 2>&1 ||
        security delete-keychain "$KEYCHAIN_PATH" >/dev/null 2>&1 || true
    rm -rf -- "$SIGNING_DIR"
}
trap cleanup EXIT

key_path="$SIGNING_DIR/AuthKey_$ID.p8"
test -n "$KEY"
printf '%s\n' "$KEY" > "$key_path"
unset KEY

# The certificate already in use. This build must never create one: Apple allows only two.
export CERT_PATH="$SIGNING_DIR/distribution.p12"
: "${CERT_P12:?Add the DIST_CERT_P12 repository secret}" "${CERT_PASSWORD:?Add the DIST_CERT_PASSWORD repository secret}"
printf '%s' "$CERT_P12" | base64 -D > "$CERT_PATH"
unset CERT_P12

mkdir -p "$SIGNING_DIR/fastlane"
cat > "$SIGNING_DIR/fastlane/Fastfile" <<'RUBY'
require "open3"
require "openssl"

default_platform(:ios)

platform :ios do
  lane :prepare_distribution do
    signing_dir = ENV.fetch("SIGNING_DIR")
    profile_name = ENV.fetch("PROFILE_NAME")
    keychain = ENV.fetch("KEYCHAIN_PATH")
    password = ENV.fetch("KEYCHAIN_PASSWORD")
    key_id = ENV.fetch("ID")
    credentials = app_store_connect_api_key(
      key_id: key_id,
      issuer_id: ENV.fetch("ISSUER"),
      key_filepath: File.join(signing_dir, "AuthKey_#{key_id}.p8")
    )
    create_keychain(
      path: keychain, password: password, default_keychain: true,
      unlock: true, timeout: 7200
    )
    keychain_path = ["#{keychain}-db", keychain].find { |path| File.file?(path) }
    UI.user_error!("The TestFlight signing keychain was not created") unless keychain_path

    import_certificate(
      certificate_path: ENV.fetch("CERT_PATH"), certificate_password: ENV.fetch("CERT_PASSWORD"),
      keychain_path: keychain_path, keychain_password: password
    )
    FastlaneCore::CertChecker.install_missing_wwdr_certificates(in_keychain: keychain_path)

    pem, = Open3.capture2("security", "find-certificate", "-c", "Apple Distribution", "-p", keychain_path)
    serial = OpenSSL::X509::Certificate.new(pem).serial
    certificate = Spaceship::ConnectAPI::Certificate.all.find { |c| c.serial_number.to_s.to_i(16) == serial }
    UI.user_error!("The saved distribution certificate is no longer in the Apple account. No new one was made.") unless certificate

    get_provisioning_profile(
      api_key: credentials, app_identifier: ENV.fetch("BUNDLE_ID"),
      cert_id: certificate.id,
      output_path: signing_dir, provisioning_name: profile_name,
      ignore_profiles_with_different_name: true
    )
    update_code_signing_settings(
      path: File.join(ENV.fetch("GITHUB_WORKSPACE"), "ios/CallPilot.xcodeproj"),
      targets: ["CallPilot"], build_configurations: ["Release"],
      use_automatic_signing: false, team_id: ENV.fetch("TEAM_ID"),
      sdk: "iphoneos*", code_sign_identity: "Apple Distribution",
      profile_name: profile_name
    )
  end
end
RUBY
(cd "$SIGNING_DIR" && fastlane ios prepare_distribution)
unset CERT_PASSWORD

archive_path="$RUNNER_TEMP/CallPilot.xcarchive"
if ! xcodebuild -workspace ios/CallPilot.xcworkspace -scheme CallPilot -configuration Release \
    -destination 'generic/platform=iOS' -archivePath "$archive_path" archive > "$RUNNER_TEMP/archive.log" 2>&1; then
    grep -E "error:|ARCHIVE" "$RUNNER_TEMP/archive.log" || true
    tail -40 "$RUNNER_TEMP/archive.log"
    exit 1
fi

python3 - <<'PY'
import os
import plistlib
from pathlib import Path

options = {
    "method": "app-store-connect",
    "destination": "upload",
    "teamID": os.environ["TEAM_ID"],
    "signingStyle": "manual",
    "signingCertificate": "Apple Distribution",
    "provisioningProfiles": {os.environ["BUNDLE_ID"]: os.environ["PROFILE_NAME"]},
    "manageAppVersionAndBuildNumber": False,
}
path = Path(os.environ["SIGNING_DIR"]) / "export.plist"
path.write_bytes(plistlib.dumps(options))
PY
xcodebuild -exportArchive -archivePath "$archive_path" -exportPath "$RUNNER_TEMP/export" \
    -exportOptionsPlist "$SIGNING_DIR/export.plist" -allowProvisioningUpdates \
    -authenticationKeyPath "$key_path" -authenticationKeyID "$ID" -authenticationKeyIssuerID "$ISSUER"
