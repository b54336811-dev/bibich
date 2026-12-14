export interface VoiceSignalPayload {
  targetId: string;
  signalType: 'offer' | 'answer' | 'ice';
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

export class VoiceChatManager {
  private localStream: MediaStream | null = null;
  private peers = new Map<string, RTCPeerConnection>();
  private audioElements = new Map<string, HTMLAudioElement>();
  private selfId: string | null = null;
  private audioCtx: AudioContext | null = null;
  private speakingRaf: number | null = null;
  private lastSpeaking = false;

  private sendSignal: (payload: VoiceSignalPayload) => void;
  private onSpeakingChange: (speaking: boolean) => void;

  constructor(
    sendSignal: (payload: VoiceSignalPayload) => void,
    onSpeakingChange: (speaking: boolean) => void
  ) {
    this.sendSignal = sendSignal;
    this.onSpeakingChange = onSpeakingChange;
  }

  setSelfId(id: string | null) {
    this.selfId = id;
  }

  isMicActive(): boolean {
    return this.localStream !== null;
  }

  async enableMic(peerIds: string[]): Promise<void> {
    if (this.localStream) return;

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    this.localStream = stream;
    this.startSpeakingMonitor(stream);

    // Attach mic track to existing peers or initiate connections
    for (const peerId of peerIds) {
      if (peerId === this.selfId) continue;
      await this.connectToPeer(peerId, true);
    }
  }

  disableMic() {
    if (this.speakingRaf !== null) {
      window.cancelAnimationFrame(this.speakingRaf);
      this.speakingRaf = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }
    if (this.lastSpeaking) {
      this.lastSpeaking = false;
      this.onSpeakingChange(false);
    }

    // Renegotiate or remove senders from existing peers
    for (const [peerId, pc] of this.peers.entries()) {
      for (const sender of pc.getSenders()) {
        if (sender.track) {
          try {
            pc.removeTrack(sender);
          } catch {
            // Ignore closed pc
          }
        }
      }
      void this.sendOffer(peerId, pc);
    }
  }

  private startSpeakingMonitor(stream: MediaStream) {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.audioCtx = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      const check = () => {
        if (!this.localStream) return;
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          sum += data[i];
        }
        const avg = sum / data.length;
        const speakingNow = avg > 16;
        if (speakingNow !== this.lastSpeaking) {
          this.lastSpeaking = speakingNow;
          this.onSpeakingChange(speakingNow);
        }
        this.speakingRaf = window.requestAnimationFrame(check);
      };
      this.speakingRaf = window.requestAnimationFrame(check);
    } catch {
      // Optional speaking indicator
    }
  }

  private createPeerConnection(peerId: string): RTCPeerConnection {
    const existing = this.peers.get(peerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });

    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        pc.addTrack(track, this.localStream);
      }
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.sendSignal({
          targetId: peerId,
          signalType: 'ice',
          candidate: event.candidate.toJSON(),
        });
      }
    };

    pc.ontrack = (event) => {
      const remoteStream = event.streams[0];
      if (!remoteStream) return;
      let audio = this.audioElements.get(peerId);
      if (!audio) {
        audio = new Audio();
        audio.autoplay = true;
        this.audioElements.set(peerId, audio);
      }
      audio.srcObject = remoteStream;
      void audio.play().catch(() => {});
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.removePeer(peerId);
      }
    };

    this.peers.set(peerId, pc);
    return pc;
  }

  private async sendOffer(peerId: string, pc: RTCPeerConnection) {
    try {
      const offer = await pc.createOffer({ offerToReceiveAudio: true });
      await pc.setLocalDescription(offer);
      this.sendSignal({
        targetId: peerId,
        signalType: 'offer',
        sdp: pc.localDescription?.toJSON(),
      });
    } catch {
      // Ignore transient negotiation errors
    }
  }

  async connectToPeer(peerId: string, forceOffer = false) {
    if (!this.selfId || peerId === this.selfId) return;
    const pc = this.createPeerConnection(peerId);

    if (this.localStream) {
      const activeTrackIds = new Set(
        pc.getSenders().map((s) => s.track?.id).filter(Boolean)
      );
      for (const track of this.localStream.getAudioTracks()) {
        if (!activeTrackIds.has(track.id)) {
          pc.addTrack(track, this.localStream);
        }
      }
    }

    if (forceOffer || this.selfId < peerId) {
      await this.sendOffer(peerId, pc);
    }
  }

  async handleSignal(
    fromId: string,
    signalType: 'offer' | 'answer' | 'ice',
    sdp?: RTCSessionDescriptionInit,
    candidate?: RTCIceCandidateInit
  ) {
    const pc = this.createPeerConnection(fromId);

    try {
      if (signalType === 'offer' && sdp) {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        if (this.localStream) {
          const activeTrackIds = new Set(
            pc.getSenders().map((s) => s.track?.id).filter(Boolean)
          );
          for (const track of this.localStream.getAudioTracks()) {
            if (!activeTrackIds.has(track.id)) {
              pc.addTrack(track, this.localStream);
            }
          }
        }
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.sendSignal({
          targetId: fromId,
          signalType: 'answer',
          sdp: pc.localDescription?.toJSON(),
        });
      } else if (signalType === 'answer' && sdp) {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      } else if (signalType === 'ice' && candidate) {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      }
    } catch {
      // Ignore out-of-order signaling safely
    }
  }

  removePeer(peerId: string) {
    const pc = this.peers.get(peerId);
    if (pc) {
      pc.close();
      this.peers.delete(peerId);
    }
    const audio = this.audioElements.get(peerId);
    if (audio) {
      audio.srcObject = null;
      this.audioElements.delete(peerId);
    }
  }

  destroy() {
    this.disableMic();
    for (const peerId of Array.from(this.peers.keys())) {
      this.removePeer(peerId);
    }
  }
}
