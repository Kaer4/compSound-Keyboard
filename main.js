document.addEventListener("DOMContentLoaded", function(event) {
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    
    const globalGain = audioCtx.createGain();
    globalGain.gain.setValueAtTime(0.8, audioCtx.currentTime);
    globalGain.connect(audioCtx.destination);
    
    const nyquist = audioCtx.sampleRate / 2;
    
    // ADSR Envelope params
    const attackTime = 0.2;   
    const decayTime = 0.2;  
    const sustainLevel = 0.6; //60% of peak during sustain
    const releaseTime = 0.3; 
    
    const keyboardFrequencyMap = {
        '90': 261.625565300598634,  //Z - C
        '83': 277.182630976872096,  //S - C#
        '88': 293.664767917407560,  //X - D
        '68': 311.126983722080910,  //D - D#
        '67': 329.627556912869929,  //C - E
        '86': 349.228231433003884,  //V - F
        '71': 369.994422711634398,  //G - F#
        '66': 391.995435981749294,  //B - G
        '72': 415.304697579945138,  //H - G#
        '78': 440.000000000000000,  //N - A
        '74': 466.163761518089916,  //J - A#
        '77': 493.883301256124111,  //M - B
        '81': 523.251130601197269,  //Q - C
        '50': 554.365261953744192,  //2 - C#
        '87': 587.329535834815120,  //W - D
        '51': 622.253967444161821,  //3 - D#
        '69': 659.255113825739859,  //E - E
        '82': 698.456462866007768,  //R - F
        '53': 739.988845423268797,  //5 - F#
        '84': 783.990871963498588,  //T - G
        '54': 830.609395159890277,  //6 - G#
        '89': 880.000000000000000,  //Y - A
        '55': 932.327523036179832,  //7 - A#
        '85': 987.766602512248223,  //U - B
    };
    
   
    const waveformSelect = document.getElementById('waveform');


    //Added my octave shift here
    let octaveShift = 0;
    const octaveDisplay = document.getElementById('octave-display');
    
    function updateOctaveDisplay() {
        if (octaveDisplay) {
            const sign = octaveShift >= 0 ? '+' : '';
            octaveDisplay.textContent = `Octave: ${sign}${octaveShift}`;
        }
    }
    
    //Add key listeners
    window.addEventListener('keydown', keyDown, false);
    window.addEventListener('keyup', keyUp, false);

    //Track active oscillators and their gain nodes for each key
    const activeOscillators = {};
    
    //Get the number of active voices
    function getVoiceCount() {
        return Object.keys(activeOscillators).length;
    }
    
    //Calculate per-voice gain to prevent clipping 
    function getPerVoiceGain() {
        const voiceCount = getVoiceCount();
        return voiceCount > 0 ? 1 / voiceCount : 1;
    }
    
    //Update all active voices' gains when voice count changes
    function updateAllGains() {
        const peakGain = getPerVoiceGain();
        const sustainGain = peakGain * sustainLevel;
        const now = audioCtx.currentTime;
        
        for (const key in activeOscillators) {
            const { noteGain } = activeOscillators[key];
            
            //Update stored sustain gain for this note
            activeOscillators[key].sustainGain = sustainGain;
            
            //Smoothly transition to new sustain level
            noteGain.gain.cancelScheduledValues(now);
            noteGain.gain.setValueAtTime(noteGain.gain.value, now);
            noteGain.gain.setTargetAtTime(sustainGain, now, 0.02);
        }
    }
    
    function keyDown(event) {
        const key = (event.detail || event.which).toString();
        
        //Arrow keys for octave shift here!
        if (event.key === 'ArrowUp') {
            octaveShift++;
            updateOctaveDisplay();
            return;
        }
        if (event.key === 'ArrowDown') {
            octaveShift--;
            updateOctaveDisplay();
            return;
        }
        
        if (keyboardFrequencyMap[key] && !activeOscillators[key]) {
            playNote(key);
        }
    }
    
    function keyUp(event) {
        const key = (event.detail || event.which).toString();
        if (keyboardFrequencyMap[key] && activeOscillators[key]) {
            stopNote(key);
        }
    }
    
    function playNote(key) {
        //Apply octave shift to frequency
        const baseFreq = keyboardFrequencyMap[key];
        const frequency = baseFreq * Math.pow(2, octaveShift);
        
        //Rule 2: Check against Nyquist frequency
        if (frequency >= nyquist) {
            console.warn(`Frequency ${frequency}Hz exceeds Nyquist limit (${nyquist}Hz)`);
            return;
        }
        
        const osc = audioCtx.createOscillator();
        osc.frequency.setValueAtTime(frequency, audioCtx.currentTime);
        osc.type = waveformSelect.value; // use selected waveform
        
        //Create per-note gain node for ADSR envelope
        const noteGain = audioCtx.createGain();
        const now = audioCtx.currentTime;
        
        noteGain.gain.setValueAtTime(0, now);
        
        osc.connect(noteGain).connect(globalGain);
        osc.start();
        
        //Store osc, gain node, and sustain target for release
        activeOscillators[key] = { osc, noteGain };
        
        //Calculate per-voice gain based on new voice count
        const peakGain = getPerVoiceGain();
        const sustainGain = peakGain * sustainLevel;
        
        //Store sustain gain for this note
        activeOscillators[key].sustainGain = sustainGain;
        
        //Attack: ramp from 0 to peak
        noteGain.gain.setTargetAtTime(peakGain, now, attackTime / 3);
        
        //Decay: after attack, ramp from peak to sustain level
        //Schedule decay to start after attack completes 
        noteGain.gain.setTargetAtTime(sustainGain, now + attackTime, decayTime / 3);
        
        //Sustain: holds at sustainGain until key is released (handled in stopNote)
        
        //Update all other voices to new lower gain
        updateAllGains();
    }
    
    function stopNote(key) {
        const { osc, noteGain } = activeOscillators[key];
        const now = audioCtx.currentTime;
        
       
        //Cancel any scheduled values and set current value
        noteGain.gain.cancelScheduledValues(now);
        noteGain.gain.setValueAtTime(noteGain.gain.value, now);
        
        //Release: decay to zero
        noteGain.gain.setTargetAtTime(0, now, releaseTime / 3);
        
        //Stop oscillator after release completes
        osc.stop(now + releaseTime);
        
        //Remove from active oscillators
        delete activeOscillators[key];
        
        //Update remaining voices to new higher gain
        updateAllGains();
    }
});