#!/usr/bin/env python3
"""DJINN v3 — Oracle Backend"""
import asyncio, websockets, cv2, numpy as np, base64, json
import threading, time, os, sys, urllib.request
import sounddevice as sd, librosa
from scipy import signal as sp_signal
from scipy.io import wavfile as scipy_wavfile
from http.server import HTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

SR = 44100; BLOCK = 1024; WS_PORT = 8790; HTTP_PORT = 8791
HERE  = os.path.dirname(os.path.abspath(__file__))
SONGS = os.path.join(HERE, 'songs')
os.makedirs(SONGS, exist_ok=True)
MODEL_PATH = os.path.join(HERE, '..', 'hand_landmarker.task')
MODEL_URL  = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"

# ── Gesture normalization ───────────────────────────────────────────────────────
Y_MIN, Y_MAX = 0.15, 0.85  # wrist Y range in practice
X_MIN, X_MAX = 0.08, 0.92  # wrist X range in practice

def norm_y(y): return max(0.0, min(1.0, (y - Y_MIN) / (Y_MAX - Y_MIN)))
def norm_x(x): return max(0.0, min(1.0, (x - X_MIN) / (X_MAX - X_MIN)))

# ── Audio Deck ─────────────────────────────────────────────────────────────────
class Deck:
    def __init__(self, name):
        self.name = name; self.audio = None; self.pos = 0.0
        self.playing = False; self.volume = 1.0; self.rate = 1.0
        self.bpm = 0.0; self.loop_on = False
        self.loop_start = 0; self.loop_end = 0
        self.filter_type = None; self.filter_freq = 2000.0
        self._lock = threading.Lock(); self.loading = False; self.filename = ""
        self.waveform_data = []

        # EQ (dB, -12 to +12)
        self.eq_lo = 0.0
        self.eq_mid = 0.0
        self.eq_hi = 0.0

        # Echo effect
        self.fx_echo = False
        self._echo_buf = np.zeros((SR * 3, 2), dtype=np.float32)
        self._echo_pos = 0

        # Flanger effect
        self.fx_flanger = False
        self._flanger_phase = 0.0

        # Hot cues {0: sample_pos, 1: ..., 2: ..., 3: ...}
        self.hot_cues = {}

        # BPM sync / nudge
        self.nudge = 0.0  # temp rate offset, decays to 0 over ~2s

    def load(self, path):
        self.loading = True; self.playing = False
        try:
            y, sr = librosa.load(path, sr=SR, mono=False)
            if y.ndim == 1: y = np.stack([y, y])
            self.audio = y.T.astype(np.float32)
            tempo, _ = librosa.beat.beat_track(y=y[0], sr=sr)
            self.bpm = float(tempo); self.pos = 0.0
            self.filename = os.path.basename(path)
            mono = y[0]; step = max(1, len(mono)//500)
            self.waveform_data = [float(np.max(np.abs(mono[i:i+step])))
                                  for i in range(0, len(mono), step)][:500]
            self.playing = True
            print(f"[{self.name}] {self.filename}  BPM={self.bpm:.1f}")
        except Exception as e:
            print(f"[{self.name}] Load error: {e}")
        finally:
            self.loading = False

    def get_block(self, frames):
        with self._lock:
            if self.audio is None or not self.playing:
                return np.zeros((frames, 2), dtype=np.float32)
            total = len(self.audio)
            effective_rate = self.rate + self.nudge
            # Decay nudge each block
            self.nudge *= 0.995
            if abs(self.nudge) < 0.0001:
                self.nudge = 0.0
            n = max(1, int(frames * abs(effective_rate)))
            i0 = int(self.pos) % total; i1 = i0 + n
            chunk = self.audio[i0:i1] if i1 <= total else np.concatenate([self.audio[i0:], self.audio[:i1-total]])
            if n != frames and n > 0:
                xs = np.linspace(0, n-1, frames)
                chunk = np.stack([np.interp(xs, np.arange(n), chunk[:,c]) for c in range(2)], axis=1)
            chunk = chunk[:frames]
            if len(chunk) < frames:
                chunk = np.pad(chunk, ((0, frames-len(chunk)), (0,0)))
            self.pos = (self.pos + n) % total
            if self.loop_on and self.pos >= self.loop_end:
                self.pos = self.loop_start
            # EQ
            chunk = self._apply_eq(chunk)
            # Filter
            if self.filter_type:
                chunk = self._filter(chunk)
            # FX chain
            if self.fx_echo:
                chunk = self._apply_echo(chunk, frames)
            if self.fx_flanger:
                chunk = self._apply_flanger(chunk, frames)
            return (chunk * self.volume).astype(np.float32)

    def _apply_eq(self, chunk):
        """Apply 3-band EQ using biquad shelving/peaking filters. Robust — skips band if gain ~1."""
        try:
            out = chunk.astype(np.float64)
            nyq = SR / 2.0

            # Low shelf at 200 Hz
            if abs(self.eq_lo) >= 0.2:
                gain_lin = 10 ** (self.eq_lo / 20.0)
                b, a = sp_signal.iirpeak(200 / nyq, 0.707) if False else \
                       self._low_shelf_coeffs(200, self.eq_lo)
                out = sp_signal.lfilter(b, a, out, axis=0)
                out *= gain_lin / (10 ** (self.eq_lo / 20.0))  # cancel accidental gain
                # Actually do it cleanly:
                out = chunk.astype(np.float64)
                b, a = self._low_shelf_coeffs(200, self.eq_lo)
                out = sp_signal.lfilter(b, a, out, axis=0)

            # Peaking filter at 1kHz for mid
            if abs(self.eq_mid) >= 0.2:
                b, a = self._peaking_coeffs(1000, self.eq_mid, Q=1.0)
                out = sp_signal.lfilter(b, a, out, axis=0)

            # High shelf at 8kHz
            if abs(self.eq_hi) >= 0.2:
                b, a = self._high_shelf_coeffs(8000, self.eq_hi)
                out = sp_signal.lfilter(b, a, out, axis=0)

            return out.astype(np.float32)
        except Exception as e:
            return chunk  # audio glitches worse than no EQ

    def _low_shelf_coeffs(self, freq, db_gain):
        """Bilinear-transform low shelf filter coefficients."""
        A = 10 ** (db_gain / 40.0)
        w0 = 2 * np.pi * freq / SR
        cos_w0 = np.cos(w0)
        sin_w0 = np.sin(w0)
        S = 1.0  # shelf slope
        alpha = sin_w0 / 2 * np.sqrt((A + 1/A) * (1/S - 1) + 2)
        b0 =     A * ((A+1) - (A-1)*cos_w0 + 2*np.sqrt(A)*alpha)
        b1 =  2*A * ((A-1) - (A+1)*cos_w0)
        b2 =     A * ((A+1) - (A-1)*cos_w0 - 2*np.sqrt(A)*alpha)
        a0 =         (A+1) + (A-1)*cos_w0 + 2*np.sqrt(A)*alpha
        a1 =    -2 * ((A-1) + (A+1)*cos_w0)
        a2 =         (A+1) + (A-1)*cos_w0 - 2*np.sqrt(A)*alpha
        return np.array([b0/a0, b1/a0, b2/a0]), np.array([1.0, a1/a0, a2/a0])

    def _high_shelf_coeffs(self, freq, db_gain):
        """Bilinear-transform high shelf filter coefficients."""
        A = 10 ** (db_gain / 40.0)
        w0 = 2 * np.pi * freq / SR
        cos_w0 = np.cos(w0)
        sin_w0 = np.sin(w0)
        S = 1.0
        alpha = sin_w0 / 2 * np.sqrt((A + 1/A) * (1/S - 1) + 2)
        b0 =     A * ((A+1) + (A-1)*cos_w0 + 2*np.sqrt(A)*alpha)
        b1 = -2*A * ((A-1) + (A+1)*cos_w0)
        b2 =     A * ((A+1) + (A-1)*cos_w0 - 2*np.sqrt(A)*alpha)
        a0 =         (A+1) - (A-1)*cos_w0 + 2*np.sqrt(A)*alpha
        a1 =     2 * ((A-1) - (A+1)*cos_w0)
        a2 =         (A+1) - (A-1)*cos_w0 - 2*np.sqrt(A)*alpha
        return np.array([b0/a0, b1/a0, b2/a0]), np.array([1.0, a1/a0, a2/a0])

    def _peaking_coeffs(self, freq, db_gain, Q=1.0):
        """Peaking EQ biquad coefficients."""
        A = 10 ** (db_gain / 40.0)
        w0 = 2 * np.pi * freq / SR
        alpha = np.sin(w0) / (2 * Q)
        b0 =  1 + alpha * A
        b1 = -2 * np.cos(w0)
        b2 =  1 - alpha * A
        a0 =  1 + alpha / A
        a1 = -2 * np.cos(w0)
        a2 =  1 - alpha / A
        return np.array([b0/a0, b1/a0, b2/a0]), np.array([1.0, a1/a0, a2/a0])

    def _apply_echo(self, chunk, frames):
        """Circular buffer echo: 375ms delay, feedback 0.45, wet 0.4."""
        try:
            delay_samples = int(SR * 0.375)
            feedback = 0.45
            wet = 0.4
            out = chunk.copy()
            for i in range(frames):
                read_pos = (self._echo_pos - delay_samples) % len(self._echo_buf)
                delayed = self._echo_buf[read_pos]
                wet_sample = chunk[i] + delayed * feedback
                self._echo_buf[self._echo_pos] = wet_sample
                out[i] = chunk[i] * (1 - wet) + delayed * wet
                self._echo_pos = (self._echo_pos + 1) % len(self._echo_buf)
            return out.astype(np.float32)
        except Exception:
            return chunk

    def _apply_flanger(self, chunk, frames):
        """Vectorized flanger: LFO 0.4Hz, max delay 4ms, wet 0.5."""
        try:
            max_delay_samples = int(SR * 0.004)  # 4ms
            lfo_freq = 0.4  # Hz
            wet = 0.5
            buf_len = max_delay_samples + 2

            # LFO phase steps for this block
            phase_step = lfo_freq / SR
            phases = self._flanger_phase + np.arange(frames) * phase_step
            self._flanger_phase = phases[-1] + phase_step

            # LFO -> delay amount in samples (0 to max_delay_samples)
            lfo_vals = (np.sin(2 * np.pi * phases) + 1.0) * 0.5  # 0..1
            delay_amounts = lfo_vals * max_delay_samples  # float samples

            # Build a short circular buffer from chunk history
            # For simplicity: pad chunk at front with zeros to handle lookback
            pad = np.zeros((max_delay_samples + 1, 2), dtype=np.float32)
            padded = np.concatenate([pad, chunk], axis=0)

            # For each sample, interpolate from padded signal
            src_indices = np.arange(frames) + max_delay_samples + 1  # offset by pad
            delayed_indices = src_indices - delay_amounts  # float
            i0 = np.floor(delayed_indices).astype(int)
            i1 = i0 + 1
            frac = (delayed_indices - i0)[:, None]  # (frames, 1) for broadcast

            i0 = np.clip(i0, 0, len(padded) - 2)
            i1 = np.clip(i1, 0, len(padded) - 1)

            delayed_ch = padded[i0] * (1 - frac) + padded[i1] * frac

            out = chunk * (1 - wet) + delayed_ch * wet
            return out.astype(np.float32)
        except Exception:
            return chunk

    def _filter(self, chunk):
        nyq = SR/2; norm = max(0.01, min(0.99, self.filter_freq/nyq))
        try:
            b, a = sp_signal.butter(2, norm, btype=self.filter_type)
            return sp_signal.lfilter(b, a, chunk, axis=0).astype(np.float32)
        except: return chunk

    def set_hotcue(self, idx):
        self.hot_cues[idx] = int(self.pos)

    def jump_hotcue(self, idx):
        if idx in self.hot_cues:
            self.pos = float(self.hot_cues[idx])

    @property
    def progress(self): return self.pos/len(self.audio) if self.audio is not None else 0.0
    @property
    def elapsed(self): return self.pos/SR
    @property
    def duration(self): return len(self.audio)/SR if self.audio is not None else 0.0

    def to_dict(self):
        return dict(
            filename=self.filename, playing=self.playing,
            progress=float(self.progress), elapsed=float(self.elapsed),
            duration=float(self.duration), bpm=float(self.bpm),
            loopOn=self.loop_on, filterType=self.filter_type,
            waveform=self.waveform_data[:200],
            eqLo=self.eq_lo, eqMid=self.eq_mid, eqHi=self.eq_hi,
            fxEcho=self.fx_echo, fxFlanger=self.fx_flanger,
            rate=self.rate,
            hotCues={str(k): v for k, v in self.hot_cues.items()},
        )

# ── Global State ───────────────────────────────────────────────────────────────
deck_a = Deck("A"); deck_b = Deck("B")
crossfade = 0.5; master = 0.8
connected_ws = set()
gesture_state = dict(
    crossfade=0.5, volume=0.8,
    leftHand=False, rightHand=False,
    filterType=None,
    scratchA=False, scratchB=False,
    drop=False,
    loopA=False, loopB=False,
)
frame_b64 = None
hand_detector = None

# ── Library ────────────────────────────────────────────────────────────────────
library = {}
AUDIO_EXTS = ('.mp3', '.wav', '.flac', '.m4a', '.ogg', '.aac')

def scan_file(filepath):
    fn = os.path.basename(filepath)
    try:
        y, sr = librosa.load(filepath, sr=SR, mono=True, duration=60)
        tempo, _ = librosa.beat.beat_track(y=y, sr=sr)
        full, _ = librosa.load(filepath, sr=SR, mono=True)
        dur = round(len(full) / SR, 1)
        library[fn] = {'filename': fn, 'bpm': round(float(tempo), 1), 'duration': dur}
        print(f"[LIB] {fn}  BPM={tempo:.1f}  {dur:.0f}s")
    except Exception as e:
        print(f"[LIB] Error {fn}: {e}")
        library[fn] = {'filename': fn, 'bpm': 0.0, 'duration': 0.0}

def scan_library():
    for f in sorted(os.listdir(SONGS)):
        if f.lower().endswith(AUDIO_EXTS) and f not in library:
            scan_file(os.path.join(SONGS, f))

threading.Thread(target=scan_library, daemon=True, name="LibScan").start()

# ── Recording ──────────────────────────────────────────────────────────────────
rec_chunks = []
is_recording = False
rec_start = 0.0

# ── Audio Callback ─────────────────────────────────────────────────────────────
def audio_cb(outdata, frames, t, status):
    a = deck_a.get_block(frames); b = deck_b.get_block(frames)
    mixed = np.clip((a*(1-crossfade) + b*crossfade)*master, -1, 1).astype(np.float32)
    outdata[:] = mixed
    if is_recording:
        rec_chunks.append(mixed.copy())

stream = sd.OutputStream(samplerate=SR, blocksize=BLOCK, channels=2, dtype='float32', callback=audio_cb)
stream.start()

# ── Hand Tracking ──────────────────────────────────────────────────────────────
def init_hands():
    global hand_detector
    try:
        import mediapipe as mp
        from mediapipe.tasks import python as mp_tasks
        from mediapipe.tasks.python import vision as mp_vision
        mpath = MODEL_PATH
        if not os.path.exists(mpath):
            mpath = os.path.join(HERE, 'hand_landmarker.task')
        if not os.path.exists(mpath):
            print("[DJINN] Downloading hand model…"); urllib.request.urlretrieve(MODEL_URL, mpath)
        opts = mp_vision.HandLandmarkerOptions(
            base_options=mp_tasks.BaseOptions(model_asset_path=mpath),
            num_hands=2, min_hand_detection_confidence=0.5,
            min_hand_presence_confidence=0.5, min_tracking_confidence=0.5,
            running_mode=mp_vision.RunningMode.IMAGE)
        hand_detector = mp_vision.HandLandmarker.create_from_options(opts)
        print("[DJINN] Hand tracking ready")
    except Exception as e:
        print(f"[DJINN] Hand tracking unavailable: {e}")

HAND_CONN = [(0,1),(1,2),(2,3),(3,4),(0,5),(5,6),(6,7),(7,8),(5,9),(9,10),(10,11),(11,12),
             (9,13),(13,14),(14,15),(15,16),(13,17),(17,18),(18,19),(19,20),(0,17)]

def dist(a, b): return ((a.x-b.x)**2+(a.y-b.y)**2)**0.5

def fingers_up(lms):
    tips=[8,12,16,20]; pips=[6,10,14,18]
    return sum(1 for t,p in zip(tips,pips) if lms[t].y<lms[p].y) + (1 if lms[4].x<lms[3].x else 0)

def is_pinch(lms):
    return dist(lms[4], lms[8]) < 0.06 and fingers_up(lms) <= 1

def is_peace(lms):
    """✌ — index and middle up, ring and pinky down."""
    return (lms[8].y < lms[6].y and   # index up
            lms[12].y < lms[10].y and  # middle up
            lms[16].y > lms[14].y and  # ring down
            lms[20].y > lms[18].y)     # pinky down

def is_point(lms):
    """Index up, middle (and others) down."""
    return (lms[8].y < lms[6].y and    # index tip above pip
            lms[12].y > lms[10].y)     # middle tip below pip

def is_fist(lms):
    return fingers_up(lms) == 0

def process_hands(result):
    global crossfade, master, gesture_state
    all_lms = result.hand_landmarks or []; handedness = result.handedness or []
    left = right = None
    for i, lms in enumerate(all_lms):
        label = handedness[i][0].category_name if i < len(handedness) else "Right"
        # front camera is mirrored — swap handedness labels
        if label == "Left": right = lms
        else: left = lms

    gesture_state['leftHand'] = left is not None
    gesture_state['rightHand'] = right is not None

    # ── Left hand ──────────────────────────────────────────────────────────────
    if left:
        # Crossfade (normalized X)
        crossfade = norm_x(left[0].x)
        gesture_state['crossfade'] = crossfade

        if is_pinch(left):
            # Scratch A: freeze deck A
            deck_a.rate = 0.0
            gesture_state['scratchA'] = True
        elif is_point(left):
            # Nudge A based on L.x position
            deck_a.rate = 1.0
            gesture_state['scratchA'] = False
            nx = norm_x(left[0].x)
            if nx < 0.4:
                deck_a.nudge = -0.05   # slow down
            elif nx > 0.6:
                deck_a.nudge = +0.05   # speed up
            else:
                deck_a.nudge = 0.0    # neutral
        elif is_peace(left):
            # Loop A on
            if not deck_a.loop_on and deck_a.audio is not None:
                spb = int(SR * 60 / max(deck_a.bpm, 60))
                deck_a.loop_start = int(deck_a.pos)
                deck_a.loop_end = int(deck_a.pos) + spb * 16
                deck_a.loop_on = True
            gesture_state['scratchA'] = False
        else:
            deck_a.loop_on = False
            deck_a.rate = 1.0
            gesture_state['scratchA'] = False

        gesture_state['loopA'] = deck_a.loop_on

    else:
        gesture_state['scratchA'] = False
        gesture_state['loopA'] = False

    # ── Right hand ─────────────────────────────────────────────────────────────
    if right:
        # Master volume (normalized Y, inverted)
        master = 1.0 - norm_y(right[0].y)
        gesture_state['volume'] = master

        if is_pinch(right):
            # Scratch B: freeze deck B
            deck_b.rate = 0.0
            gesture_state['scratchB'] = True
            gesture_state['filterType'] = deck_b.filter_type  # keep last
        elif is_peace(right):
            # Loop B on
            deck_b.rate = 1.0
            gesture_state['scratchB'] = False
            if not deck_b.loop_on and deck_b.audio is not None:
                spb = int(SR * 60 / max(deck_b.bpm, 60))
                deck_b.loop_start = int(deck_b.pos)
                deck_b.loop_end = int(deck_b.pos) + spb * 16
                deck_b.loop_on = True
        else:
            deck_b.rate = 1.0
            gesture_state['scratchB'] = False
            deck_b.loop_on = False
            # Filter gesture via spread
            spread = dist(right[4], right[20])
            if spread > 0.28:
                deck_b.filter_type = None
                gesture_state['filterType'] = None
            elif spread > 0.18:
                deck_b.filter_type = 'high'
                deck_b.filter_freq = 300 + spread * 5000
                gesture_state['filterType'] = 'high'
            else:
                deck_b.filter_type = 'low'
                deck_b.filter_freq = 100 + spread * 2000
                gesture_state['filterType'] = 'low'

        gesture_state['loopB'] = deck_b.loop_on

    else:
        gesture_state['scratchB'] = False
        gesture_state['loopB'] = False

    # ── Both fists → drop ──────────────────────────────────────────────────────
    if left and right and is_fist(left) and is_fist(right):
        gesture_state['drop'] = True
    else:
        gesture_state['drop'] = False

def draw_skeleton(frame, lms, h, w, color):
    pts = [(int(lm.x*w), int(lm.y*h)) for lm in lms]
    for a, b in HAND_CONN: cv2.line(frame, pts[a], pts[b], color, 2, cv2.LINE_AA)
    for p in pts:
        cv2.circle(frame, p, 5, color, -1, cv2.LINE_AA)
        cv2.circle(frame, p, 6, (255,255,255), 1, cv2.LINE_AA)

# ── Camera Thread ──────────────────────────────────────────────────────────────
def camera_thread():
    global frame_b64
    cap = cv2.VideoCapture(0)
    import mediapipe as mp
    while True:
        ret, frame = cap.read()
        if not ret or frame is None: time.sleep(0.05); continue
        frame = cv2.flip(frame, 1); h, w = frame.shape[:2]
        if hand_detector:
            try:
                rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
                result = hand_detector.detect(mp_img)
                process_hands(result)
                for lms in (result.hand_landmarks or []):
                    draw_skeleton(frame, lms, h, w, (255,215,0))
            except: pass
        small = cv2.resize(frame, (360, 270))
        _, buf = cv2.imencode('.jpg', small, [cv2.IMWRITE_JPEG_QUALITY, 72])
        frame_b64 = base64.b64encode(buf).decode('ascii')

threading.Thread(target=camera_thread, daemon=True, name="Camera").start()

# ── HTTP Handler ───────────────────────────────────────────────────────────────
class DJINNHandler(SimpleHTTPRequestHandler):
    def _json(self, obj, status=200):
        body = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', len(body))
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', '*')
        self.end_headers()

    def do_GET(self):
        if self.path == '/library':
            self._json(sorted(library.values(), key=lambda x: x['filename'].lower()))
        else:
            super().do_GET()

    def do_POST(self):
        global is_recording, rec_chunks, rec_start
        path = urlparse(self.path).path
        qs = parse_qs(urlparse(self.path).query)

        if path == '/upload':
            name = os.path.basename(qs.get('name', ['upload.mp3'])[0])
            length = int(self.headers.get('Content-Length', 0))
            data = self.rfile.read(length)
            filepath = os.path.join(SONGS, name)
            with open(filepath, 'wb') as f: f.write(data)
            threading.Thread(target=scan_file, args=(filepath,), daemon=True).start()
            self._json({'ok': True, 'filename': name})

        elif path == '/record/start':
            is_recording = True; rec_chunks = []; rec_start = time.time()
            self._json({'ok': True})

        elif path == '/record/stop':
            is_recording = False
            if rec_chunks:
                ts = int(time.time()); fn = f'djinn_set_{ts}.wav'
                outpath = os.path.join(SONGS, fn)
                data = np.concatenate(rec_chunks, axis=0)
                scipy_wavfile.write(outpath, SR, data)
                dur = round(len(data)/SR, 1)
                library[fn] = {'filename': fn, 'bpm': 0.0, 'duration': dur, 'isSet': True}
                print(f"[REC] Saved {fn}  {dur:.0f}s")
                self._json({'ok': True, 'filename': fn, 'duration': dur})
            else:
                self._json({'ok': False, 'error': 'no data'})

        else:
            self.send_response(404); self.end_headers()

    def log_message(self, *_): pass

def start_http():
    os.chdir(HERE)
    srv = HTTPServer(('0.0.0.0', HTTP_PORT), DJINNHandler)
    print(f"[DJINN] Open → http://localhost:{HTTP_PORT}")
    srv.serve_forever()

# ── WebSocket ──────────────────────────────────────────────────────────────────
def _get_deck(d):
    return deck_a if d.get('deck') == 'A' else deck_b

async def ws_handler(ws):
    global crossfade, master
    connected_ws.add(ws)
    print(f"[WS] Client connected ({len(connected_ws)})")
    try:
        async for msg in ws:
            try:
                d = json.loads(msg)
                t = d.get('type', '')

                if t == 'command':
                    act = d.get('action', '')
                    if act == 'toggle_A': deck_a.playing = not deck_a.playing
                    elif act == 'toggle_B': deck_b.playing = not deck_b.playing
                    elif act == 'toggle_all': deck_a.playing = not deck_a.playing; deck_b.playing = not deck_b.playing
                    elif act == 'restart_A': deck_a.pos = 0
                    elif act == 'restart_B': deck_b.pos = 0
                    elif act == 'loop_A': deck_a.loop_on = not deck_a.loop_on
                    elif act == 'loop_B': deck_b.loop_on = not deck_b.loop_on

                elif t == 'load':
                    deck = _get_deck(d)
                    path = d.get('path', '')
                    if not os.path.isabs(path):
                        path = os.path.join(SONGS, path)
                    threading.Thread(target=deck.load, args=(path,), daemon=True).start()

                elif t == 'eq':
                    deck = _get_deck(d)
                    band = d.get('band', '')
                    value = float(d.get('value', 0.0))
                    value = max(-12.0, min(12.0, value))
                    if band == 'lo': deck.eq_lo = value
                    elif band == 'mid': deck.eq_mid = value
                    elif band == 'hi': deck.eq_hi = value

                elif t == 'fx':
                    deck = _get_deck(d)
                    fx = d.get('fx', '')
                    on = bool(d.get('on', False))
                    if fx == 'echo': deck.fx_echo = on
                    elif fx == 'flanger': deck.fx_flanger = on

                elif t == 'hotcue':
                    deck = _get_deck(d)
                    idx = int(d.get('index', 0))
                    action = d.get('action', 'set')
                    if action == 'set': deck.set_hotcue(idx)
                    elif action == 'jump': deck.jump_hotcue(idx)

                elif t == 'sync':
                    # Set this deck's rate so its effective BPM matches the other deck
                    deck = _get_deck(d)
                    other = deck_b if d.get('deck') == 'A' else deck_a
                    if deck.bpm > 0 and other.bpm > 0:
                        deck.rate = other.bpm / deck.bpm

                elif t == 'nudge':
                    deck = _get_deck(d)
                    direction = int(d.get('dir', 1))
                    deck.nudge = 0.05 * direction

                elif t == 'pitch':
                    deck = _get_deck(d)
                    value = float(d.get('value', 1.0))
                    deck.rate = max(0.5, min(2.0, value))

                elif t == 'quit':
                    stream.stop(); os._exit(0)

            except Exception as e:
                print(f"[WS] Handler error: {e}")
    except websockets.exceptions.ConnectionClosed: pass
    finally: connected_ws.discard(ws)

async def broadcast():
    tick = 0
    while True:
        await asyncio.sleep(1/30)
        if not connected_ws: continue
        tick += 1
        # Only send library every ~1s (30 ticks) to avoid bloat
        lib_data = sorted(library.values(), key=lambda x: x['filename'].lower()) if tick % 30 == 0 else None
        payload = json.dumps({
            'type': 'state',
            'frame': frame_b64,
            'deck_a': deck_a.to_dict(),
            'deck_b': deck_b.to_dict(),
            'gestures': gesture_state,
            'library': lib_data,
            'recording': is_recording,
            'recTime': round(time.time() - rec_start, 1) if is_recording else 0,
        })
        dead = set()
        for ws in list(connected_ws):
            try: await ws.send(payload)
            except: dead.add(ws)
        connected_ws.difference_update(dead)

threading.Thread(target=start_http, daemon=True, name="HTTP").start()
threading.Thread(target=init_hands, daemon=True, name="HandInit").start()

async def main():
    print(f"[DJINN] WebSocket → ws://localhost:{WS_PORT}")
    if len(sys.argv) > 1:
        threading.Thread(target=deck_a.load, args=(sys.argv[1],), daemon=True).start()
    if len(sys.argv) > 2:
        threading.Thread(target=deck_b.load, args=(sys.argv[2],), daemon=True).start()
    async with websockets.serve(ws_handler, '0.0.0.0', WS_PORT):
        await broadcast()

asyncio.run(main())
