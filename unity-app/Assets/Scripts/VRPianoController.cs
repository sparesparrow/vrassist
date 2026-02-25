using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

/// <summary>
/// VR Piano Controller - Main script for raycast-based piano interaction
/// Quest 1: Uses Physics.Raycast for laser pointer, sends MIDI via BluetoothSerial
/// </summary>
public class VRPianoController : MonoBehaviour
{
    [Header("Controller Setup")]
    public Transform rightController;
    public Transform leftController;
    public LineRenderer rightLaser;
    public LineRenderer leftLaser;
    public float laserMaxDistance = 10f;
    public float laserWidth = 0.005f;

    [Header("Piano Setup")]
    public Transform pianoKeysParent;
    public LayerMask pianoKeyLayer;
    public Material defaultKeyMaterial;
    public Material highlightedMaterial;

    [Header("MIDI Settings")]
    public int baseOctave = 4;
    public int midiChannel = 1;
    public float velocitySensitivity = 1.0f;

    [Header("Haptics")]
    public float hapticDuration = 0.1f;
    public float hapticAmplitude = 0.5f;

    // Internal state
    private BluetoothMIDI bluetoothMIDI;
    private Dictionary<Collider, PianoKey> keyRegistry = new Dictionary<Collider, PianoKey>();
    private HashSet<int> activeNotes = new HashSet<int>();
    private PianoKey rightHoveredKey = null;
    private PianoKey leftHoveredKey = null;
    private Color currentColor = Color.white;

    void Start()
    {
        bluetoothMIDI = GetComponent<BluetoothMIDI>();
        if (bluetoothMIDI == null)
        {
            Debug.LogError("BluetoothMIDI component not found!");
        }

        SetupLasers();
        InitializeKeys();
    }

    void Update()
    {
        UpdateLaser(rightController, rightLaser, ref rightHoveredKey, OVRInput.Button.SecondaryIndexTrigger);
        UpdateLaser(leftController, leftLaser, ref leftHoveredKey, OVRInput.Button.PrimaryIndexTrigger);
    }

    void SetupLasers()
    {
        SetupLaserRenderer(rightLaser);
        SetupLaserRenderer(leftLaser);
    }

    void SetupLaserRenderer(LineRenderer lr)
    {
        if (lr == null) return;
        lr.startWidth = laserWidth;
        lr.endWidth = laserWidth;
        lr.positionCount = 2;
        lr.useWorldSpace = true;
    }

    void InitializeKeys()
    {
        if (pianoKeysParent == null) return;

        int noteNumber = 21 + (baseOctave * 12); // Start at A0 + octaves

        foreach (Transform keyTransform in pianoKeysParent)
        {
            Collider col = keyTransform.GetComponent<Collider>();
            if (col == null) continue;

            PianoKey key = keyTransform.GetComponent<PianoKey>();
            if (key == null)
            {
                key = keyTransform.gameObject.AddComponent<PianoKey>();
            }

            key.Initialize(noteNumber, keyTransform.name.Contains("Sharp"));
            keyRegistry[col] = key;

            noteNumber++;
            if (noteNumber > 108) break; // Max MIDI note
        }

        Debug.Log($"Initialized {keyRegistry.Count} piano keys");
    }

    void UpdateLaser(Transform controller, LineRenderer laser, ref PianoKey hoveredKey, OVRInput.Button triggerButton)
    {
        if (controller == null || laser == null) return;

        Vector3 startPos = controller.position;
        Vector3 direction = controller.forward;
        Vector3 endPos = startPos + direction * laserMaxDistance;

        Ray ray = new Ray(startPos, direction);
        RaycastHit hit;

        if (Physics.Raycast(ray, out hit, laserMaxDistance, pianoKeyLayer))
        {
            endPos = hit.point;

            PianoKey newHoveredKey = null;
            if (keyRegistry.TryGetValue(hit.collider, out newHoveredKey))
            {
                if (newHoveredKey != hoveredKey)
                {
                    if (hoveredKey != null) hoveredKey.OnHoverExit();
                    hoveredKey = newHoveredKey;
                    hoveredKey.OnHoverEnter(currentColor);
                }

                // Check trigger press
                bool triggerPressed = OVRInput.GetDown(triggerButton);
                bool triggerReleased = OVRInput.GetUp(triggerButton);

                if (triggerPressed)
                {
                    OnKeyPressed(hoveredKey, hit.point);
                }
                else if (triggerReleased)
                {
                    OnKeyReleased(hoveredKey);
                }
            }
        }
        else
        {
            if (hoveredKey != null)
            {
                hoveredKey.OnHoverExit();
                hoveredKey = null;
            }
        }

        // Update laser visual
        laser.SetPosition(0, startPos);
        laser.SetPosition(1, endPos);
    }

    void OnKeyPressed(PianoKey key, Vector3 hitPoint)
    {
        if (key == null || bluetoothMIDI == null) return;

        int velocity = CalculateVelocity(hitPoint);
        key.OnPressed(currentColor);
        bluetoothMIDI.SendNoteOn(key.NoteNumber, velocity);
        activeNotes.Add(key.NoteNumber);

        // Haptic feedback
        OVRInput.SetControllerVibration(hapticAmplitude, hapticAmplitude,
            key == rightHoveredKey ? OVRInput.Controller.RTouch : OVRInput.Controller.LTouch);

        Debug.Log($"Note ON: {key.NoteNumber} (velocity: {velocity})");
    }

    void OnKeyReleased(PianoKey key)
    {
        if (key == null || bluetoothMIDI == null) return;

        key.OnReleased();
        bluetoothMIDI.SendNoteOff(key.NoteNumber);
        activeNotes.Remove(key.NoteNumber);

        // Stop haptic
        OVRInput.SetControllerVibration(0, 0,
            key == rightHoveredKey ? OVRInput.Controller.RTouch : OVRInput.Controller.LTouch);

        Debug.Log($"Note OFF: {key.NoteNumber}");
    }

    int CalculateVelocity(Vector3 hitPoint)
    {
        // Calculate velocity based on hit position (center = max velocity)
        // For now, return fixed high velocity
        return Mathf.RoundToInt(100 * velocitySensitivity);
    }

    public void SetCurrentColor(Color color)
    {
        currentColor = color;
        if (rightLaser != null) rightLaser.startColor = color;
        if (rightLaser != null) rightLaser.endColor = color;
        if (leftLaser != null) leftLaser.startColor = color;
        if (leftLaser != null) leftLaser.endColor = color;
    }

    void OnDestroy()
    {
        // Release any stuck notes
        if (bluetoothMIDI != null)
        {
            foreach (int note in activeNotes)
            {
                bluetoothMIDI.SendNoteOff(note);
            }
        }
    }
}

/// <summary>
/// Individual piano key behavior
/// </summary>
public class PianoKey : MonoBehaviour
{
    public int NoteNumber { get; private set; }
    public bool IsBlackKey { get; private set; }

    private Renderer keyRenderer;
    private Material originalMaterial;
    private Color originalColor;
    private Color assignedColor = Color.white;
    private bool isPressed = false;
    private bool isHovered = false;

    public void Initialize(int note, bool isSharp)
    {
        NoteNumber = note;
        IsBlackKey = isSharp;

        keyRenderer = GetComponent<Renderer>();
        if (keyRenderer != null)
        {
            originalMaterial = keyRenderer.material;
            originalColor = originalMaterial.color;
        }

        assignedColor = originalColor;
    }

    public void OnHoverEnter(Color laserColor)
    {
        isHovered = true;
        if (keyRenderer != null && !isPressed)
        {
            keyRenderer.material.color = Color.Lerp(assignedColor, laserColor, 0.3f);
        }
    }

    public void OnHoverExit()
    {
        isHovered = false;
        if (keyRenderer != null && !isPressed)
        {
            keyRenderer.material.color = assignedColor;
        }
    }

    public void OnPressed(Color pressColor)
    {
        isPressed = true;
        assignedColor = pressColor;
        if (keyRenderer != null)
        {
            keyRenderer.material.color = pressColor;
        }
    }

    public void OnReleased()
    {
        isPressed = false;
        if (keyRenderer != null)
        {
            keyRenderer.material.color = isHovered ? Color.Lerp(assignedColor, Color.white, 0.3f) : assignedColor;
        }
    }
}
