/* Extra numeric variants for calculation questions.
   Each attempt draws one variant so the same formula is practised with
   different numbers. shape: window.NUMERIC_VARIANTS[questionId] = [...] */

window.NUMERIC_VARIANTS = window.NUMERIC_VARIANTS || {};

window.NUMERIC_VARIANTS['Q-L1-09'] = [
  {
    question: 'A PID controller has Kp = 3, Ki = 1.5, Kd = 0.4. At one instant e = 2, the integral term ∫e dτ = 4, and de/dt = −2. Compute u.',
    numeric: { value: 11.2, tolerance: 0.01 },
    explanation: 'u = Kp e + Ki ∫e + Kd de/dt = 3·2 + 1.5·4 + 0.4·(−2) = 6 + 6 − 0.8 = 11.2.',
    source: 'Slide 20',
  },
  {
    question: 'A PID controller has Kp = 5, Ki = 2.5, Kd = 0.2. At one instant e = −2, the integral term ∫e dτ = 3, and de/dt = 4. Compute u.',
    numeric: { value: -1.7, tolerance: 0.01 },
    explanation: 'u = 5·(−2) + 2.5·3 + 0.2·4 = −10 + 7.5 + 0.8 = −1.7.',
    source: 'Slide 20',
  },
  {
    question: 'A PID controller has Kp = 2, Ki = 0.5, Kd = 1. At one instant e = 6, the integral term ∫e dτ = 1, and de/dt = 0. Compute u.',
    numeric: { value: 12.5, tolerance: 0.01 },
    explanation: 'u = 2·6 + 0.5·1 + 1·0 = 12.5.',
    source: 'Slide 20',
  },
];

window.NUMERIC_VARIANTS['Q-L1-10'] = [
  {
    question: 'A closed-loop system samples at Ts = 0.02 s. What is the fastest oscillation period it can resolve with 10 samples per period? Give the period in seconds.',
    numeric: { value: 0.2, tolerance: 0.001, unit: 's' },
    explanation: '10 samples per period × 0.02 s = 0.2 s per period.',
    source: 'Slide 19',
  },
  {
    question: 'A closed-loop system samples at Ts = 0.005 s. What is the fastest oscillation period it can resolve with 8 samples per period? Give the period in seconds.',
    numeric: { value: 0.04, tolerance: 0.001, unit: 's' },
    explanation: '8 samples per period × 0.005 s = 0.04 s per period.',
    source: 'Slide 19',
  },
  {
    question: 'A closed-loop system samples at Ts = 0.02 s. What is the fastest oscillation period it can resolve with 15 samples per period? Give the period in seconds.',
    numeric: { value: 0.3, tolerance: 0.001, unit: 's' },
    explanation: '15 samples per period × 0.02 s = 0.3 s per period.',
    source: 'Slide 19',
  },
];

window.NUMERIC_VARIANTS['Q-L2-09'] = [
  {
    question: 'A second-order system has characteristic equation s² + 6s + 9 = 0. What is ζ?',
    numeric: { value: 1, tolerance: 0.01 },
    explanation: 'ωn² = 9 ⇒ ωn = 3; 2ζωn = 6 ⇒ ζ = 1. Critically damped.',
    source: 'Slide 34',
  },
  {
    question: 'A second-order system has characteristic equation s² + 2s + 25 = 0. What is ζ?',
    numeric: { value: 0.2, tolerance: 0.01 },
    explanation: 'ωn² = 25 ⇒ ωn = 5; 2ζωn = 2 ⇒ ζ = 0.2. Underdamped.',
    source: 'Slide 34',
  },
  {
    question: 'A second-order system has characteristic equation s² + 10s + 16 = 0. What is ζ?',
    numeric: { value: 1.25, tolerance: 0.01 },
    explanation: 'ωn² = 16 ⇒ ωn = 4; 2ζωn = 10 ⇒ ζ = 1.25. Overdamped.',
    source: 'Slide 34',
  },
];

window.NUMERIC_VARIANTS['Q-L2-10'] = [
  {
    question: 'For G(s) = 5/(s² + 6s + 64), what is the natural frequency ωn in rad/s?',
    numeric: { value: 8, tolerance: 0.1, unit: 'rad/s' },
    explanation: 'ωn = √64 = 8 rad/s. The damping ratio is 6/(2·8) = 0.375.',
    source: 'Slide 33',
  },
  {
    question: 'For G(s) = 2/(s² + 1.2s + 36), what is the natural frequency ωn in rad/s?',
    numeric: { value: 6, tolerance: 0.1, unit: 'rad/s' },
    explanation: 'ωn = √36 = 6 rad/s. The damping ratio is 1.2/(2·6) = 0.1.',
    source: 'Slide 33',
  },
  {
    question: 'For G(s) = 1/(s² + 8s + 25), what is the natural frequency ωn in rad/s?',
    numeric: { value: 5, tolerance: 0.1, unit: 'rad/s' },
    explanation: 'ωn = √25 = 5 rad/s. The damping ratio is 8/(2·5) = 0.8.',
    source: 'Slide 33',
  },
];

window.NUMERIC_VARIANTS['Q-L3-09'] = [
  {
    question: 'Euler with Δt = 0.02 has a global error of 0.4. Estimate the error at Δt = 0.01.',
    numeric: { value: 0.2, tolerance: 0.01 },
    explanation: 'Euler is first order: error ∝ Δt, so halving the step halves the error.',
    source: 'Slide 12',
  },
  {
    question: 'Euler with Δt = 0.003 has a global error of 0.15. Estimate the error at Δt = 0.001.',
    numeric: { value: 0.05, tolerance: 0.01 },
    explanation: 'error ∝ Δt, so multiplying the step by 1/3 multiplies the error by 1/3.',
    source: 'Slide 12',
  },
  {
    question: 'Euler with Δt = 0.004 has a global error of 0.08. Estimate the error at Δt = 0.016.',
    numeric: { value: 0.32, tolerance: 0.01 },
    explanation: 'error ∝ Δt, so quadrupling the step quadruples the error: 0.08 × 4 = 0.32.',
    source: 'Slide 12',
  },
];

window.NUMERIC_VARIANTS['Q-L4-10'] = [
  {
    question: 'Prior variance P⁻ = 9, sensor variance R = 3. What is the Kalman gain?',
    numeric: { value: 0.75, tolerance: 0.01 },
    explanation: 'K = P⁻/(P⁻+R) = 9/12 = 0.75.',
    source: 'Slide 10',
  },
  {
    question: 'Prior variance P⁻ = 2, sensor variance R = 8. What is the Kalman gain?',
    numeric: { value: 0.2, tolerance: 0.01 },
    explanation: 'K = 2/(2+8) = 0.2. The filter trusts the prior much more than the sensor.',
    source: 'Slide 10',
  },
  {
    question: 'Prior variance P⁻ = 5, sensor variance R = 5. What is the Kalman gain?',
    numeric: { value: 0.5, tolerance: 0.01 },
    explanation: 'K = 5/(5+5) = 0.5. Prior and sensor are weighted equally.',
    source: 'Slide 10',
  },
];

window.NUMERIC_VARIANTS['Q-L5-10'] = [
  {
    question: 'Cruise control: b = 100, Kp = 400, r = 25. What is vss in m/s?',
    numeric: { value: 20, tolerance: 0.05, unit: 'm/s' },
    explanation: 'vss = Kp r/(b + Kp) = 400·25/500 = 20 m/s.',
    source: 'Exercise 1',
  },
  {
    question: 'Cruise control: b = 200, Kp = 800, r = 15. What is vss in m/s?',
    numeric: { value: 12, tolerance: 0.05, unit: 'm/s' },
    explanation: 'vss = 800·15/(200+800) = 12 m/s, so the error is 3 m/s.',
    source: 'Exercise 1',
  },
  {
    question: 'Cruise control: b = 50, Kp = 450, r = 10. What is vss in m/s?',
    numeric: { value: 9, tolerance: 0.05, unit: 'm/s' },
    explanation: 'vss = 450·10/(50+450) = 9 m/s, so the error is 1 m/s.',
    source: 'Exercise 1',
  },
];

window.NUMERIC_VARIANTS['Q-L5-11'] = [
  {
    question: 'For the cart with Q = diag(9,0), R = 1, what is the first LQR gain k1?',
    numeric: { value: 3, tolerance: 0.01 },
    explanation: 'p2 = √(qR) = 3, so k1 = p2/R = 3. The closed loop is faster than with q = 4.',
    source: 'Exercise 3',
  },
  {
    question: 'For the cart with Q = diag(16,0), R = 4, what is the first LQR gain k1?',
    numeric: { value: 2, tolerance: 0.01 },
    explanation: 'p2 = √(16·4) = 8, so k1 = p2/R = 2.',
    source: 'Exercise 3',
  },
  {
    question: 'For the cart with Q = diag(1,0), R = 4, what is the first LQR gain k1?',
    numeric: { value: 0.5, tolerance: 0.01 },
    explanation: 'p2 = √(1·4) = 2, so k1 = 2/4 = 0.5. Cheap control makes the state penalty weak.',
    source: 'Exercise 3',
  },
];

window.NUMERIC_VARIANTS['Q-L6-10'] = [
  {
    question: 'The touch panel has σ = 4 mm and the camera σ = 2 mm. What fraction of the weight does the camera get in a static inverse-variance fusion?',
    numeric: { value: 0.8, tolerance: 0.02 },
    explanation: 'w_cam = (1/4)/(1/4 + 1/16) = 0.25/0.3125 = 0.8.',
    source: 'Slide 7',
  },
  {
    question: 'The touch panel has σ = 3 mm and the camera σ = 1 mm. What fraction of the weight does the camera get in a static inverse-variance fusion?',
    numeric: { value: 0.9, tolerance: 0.02 },
    explanation: 'w_cam = (1/1)/(1/1 + 1/9) = 1/1.111 = 0.9.',
    source: 'Slide 7',
  },
  {
    question: 'The touch panel has σ = 2 mm and the camera σ = 4 mm. What fraction of the weight does the camera get in a static inverse-variance fusion?',
    numeric: { value: 0.2, tolerance: 0.02 },
    explanation: 'w_cam = (1/16)/(1/16 + 1/4) = 0.0625/0.3125 = 0.2. The touch panel is more accurate here.',
    source: 'Slide 7',
  },
];

window.NUMERIC_VARIANTS['Q-L7-09'] = [
  {
    question: 'L₁ = L₂ = 1, target (1, 0). What is |θ₂| in degrees?',
    numeric: { value: 120, tolerance: 0.5, unit: '°' },
    explanation: 'c₂ = (1² + 0² − 1 − 1)/2 = −0.5 ⇒ |θ₂| = 120°.',
    source: 'Slide 14',
  },
  {
    question: 'L₁ = L₂ = 1, target (1.5, 0.5). What is |θ₂| in degrees?',
    numeric: { value: 75.52, tolerance: 0.5, unit: '°' },
    explanation: 'c₂ = (1.5² + 0.5² − 2)/2 = 0.25 ⇒ |θ₂| ≈ 75.52°.',
    source: 'Slide 14',
  },
  {
    question: 'L₁ = L₂ = 1, target (1.2, 0.9). What is |θ₂| in degrees?',
    numeric: { value: 82.82, tolerance: 0.5, unit: '°' },
    explanation: 'c₂ = (1.2² + 0.9² − 2)/2 = 0.125 ⇒ |θ₂| ≈ 82.82°.',
    source: 'Slide 14',
  },
];

window.NUMERIC_VARIANTS['Q-L8-10'] = [
  {
    question: 'A 3D UKF uses how many sigma points?',
    numeric: { value: 7, tolerance: 0, unit: 'points' },
    explanation: '2n + 1 = 2·3 + 1 = 7.',
    source: 'Slide 20',
  },
  {
    question: 'A 4D UKF uses how many sigma points?',
    numeric: { value: 9, tolerance: 0, unit: 'points' },
    explanation: '2n + 1 = 2·4 + 1 = 9.',
    source: 'Slide 20',
  },
  {
    question: 'A 6D UKF uses how many sigma points?',
    numeric: { value: 13, tolerance: 0, unit: 'points' },
    explanation: '2n + 1 = 2·6 + 1 = 13.',
    source: 'Slide 20',
  },
];
