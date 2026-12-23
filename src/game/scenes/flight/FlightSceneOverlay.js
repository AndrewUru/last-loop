import { transitionTo } from "../../fx/Fx.js";
import { trackScreen } from "../../systems/Analytics.js";
import { buildShareText, getShareUrl, shareFlight } from "../../systems/ShareFlight.js";
import { buildChallengeUrl } from "../../systems/FlightChallenge.js";
import { buildFlightReport } from "../../systems/FlightReport.js";
import { createShareCard } from "../../ui/shareCard.js";
import FlightReportView from "../../ui/FlightReportView.js";
import { tr } from "../../i18n.js";

export const flightSceneOverlayMethods = {
  createMissionOverlay() {
    this.resultReport = null;
    this.events.once("shutdown", () => {
      this.resultReport?.destroy();
      this.resultReport = null;
      this.shareFile = null;
    });
  },

  showMissionOverlay(result) {
    this.lastResultData = result;
    this.resultOverlayVisible = true;
    this.audio?.stopFlightSounds?.();
    const report = buildFlightReport(this.rocketDef, result, {
      journal: result.journal, log: this.flightLog, invitation: this.registry.get("invitation"),
    });
    this.reportData = report;
    this.resultReport?.destroy();
    this.resultReport = new FlightReportView(this, result, report);
    this.prepareShare(result);
  },

  startRecovery() {
    transitionTo(this, "RecoveryScene", { rocketId: this.rocketDef.id, staging: this.simulator.state.stagings[0] });
  },

  // Prepare the picture for every device, ahead of the user's tap.
  prepareShare(result) {
    this.shareUrl = buildChallengeUrl(getShareUrl(), this.rocketDef.id, result);
    this.shareFile = null;
    this.sharing = false;
    this.shareNatively = Boolean(navigator.share);
    const report = this.resultReport;
    createShareCard(this, this.rocketDef, result, new URL(this.shareUrl).host).then((file) => {
      if (this.lastResultData !== result || this.resultReport !== report) return;
      this.shareFile = file;
      report?.setShareReady(Boolean(file));
    });
  },

  async shareResult() {
    if (this.sharing) return;
    this.sharing = true;
    const report = this.resultReport;
    report?.setShareBusy(true);
    const rocket = this.rocketDef;
    const outcome = await shareFlight({
      text: buildShareText(rocket, this.lastResultData, this.shareUrl),
      file: this.shareFile, native: this.shareNatively,
    });
    if (this.resultReport !== report) return;
    this.sharing = false;
    report?.setShareBusy(false);
    if (outcome === "shared" || outcome === "copied") trackScreen(`/compartir/${rocket.id}`);
    if (outcome === "copied") report?.announce(tr("Reto copiado. Pégalo en tu conversación favorita.", "Challenge copied. Paste it in your favorite chat."));
    if (outcome === "failed") report?.announce(tr("No se pudo compartir. Puedes guardar la tarjeta e intentarlo de nuevo.", "Couldn't share. You can save the card and try again."));
  },

  downloadResultCard() {
    if (!this.shareFile) return;
    const url = URL.createObjectURL(this.shareFile);
    const link = document.createElement("a");
    link.href = url;
    link.download = this.shareFile.name;
    document.body.append(link);
    link.click();
    link.remove();
    // Let the browser consume the download before releasing the blob URL.
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    this.resultReport?.announce(tr("Tarjeta lista para guardar y compartir.", "Card ready to save and share."));
  },

  handleResultPrimaryAction() {
    if (this.reportData?.primaryIsNext) {
      this.releasePause();
      transitionTo(this, "FlightScene", { rocketId: this.lastResultData.challenge.unlocked.id });
    } else this.restartFlight();
  },

  handleResultSecondaryAction() {
    if (this.reportData?.primaryIsNext) this.restartFlight();
    else this.returnToHangar();
  },

  restartFlight() {
    this.releasePause();
    this.scene.restart({ rocketId: this.rocketDef.id, retry: true });
  },

  returnToHangar() {
    const unlocked = this.lastResultData?.challenge.unlocked;
    this.releasePause();
    transitionTo(this, "HangarScene", unlocked ? { rocketId: unlocked.id, revealId: unlocked.id } : { rocketId: this.rocketDef.id });
  },
};
