using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

/// <summary>
/// VR Color Picker - Floating palette for assigning key colors in VR
/// Attach to a Canvas set to World Space
/// </summary>
public class ColorPicker : MonoBehaviour
{
    [Header("UI Setup")]
    public Transform paletteParent;
    public GameObject colorButtonPrefab;
    public float buttonSpacing = 0.05f;
    public int buttonsPerRow = 4;

    [Header("Color Palette")]
    public Color[] presetColors = new Color[]
    {
        Color.red,
        new Color(1f, 0.5f, 0f), // Orange
        Color.yellow,
        Color.green,
        Color.cyan,
        Color.blue,
        new Color(0.5f, 0f, 1f), // Purple
        Color.magenta,
        Color.white,
        new Color(0.5f, 0.5f, 0.5f), // Gray
        Color.black,
        new Color(1f, 0.8f, 0.6f) // Skin tone
    };

    [Header("VR Interaction")]
    public float hoverScale = 1.2f;
    public float animationSpeed = 10f;
    public AudioClip selectSound;

    [Header("References")]
    public VRPianoController pianoController;
    public Text selectedColorLabel;

    // Internal state
    private List<ColorButton> colorButtons = new List<ColorButton>();
    private Color currentColor = Color.white;
    private AudioSource audioSource;

    void Start()
    {
        audioSource = GetComponent<AudioSource>();
        if (audioSource == null && selectSound != null)
        {
            audioSource = gameObject.AddComponent<AudioSource>();
        }

        CreateColorButtons();
        UpdateSelectedColor(Color.white);
    }

    void CreateColorButtons()
    {
        if (colorButtonPrefab == null || paletteParent == null) return;

        for (int i = 0; i < presetColors.Length; i++)
        {
            GameObject buttonObj = Instantiate(colorButtonPrefab, paletteParent);

            // Position in grid
            int row = i / buttonsPerRow;
            int col = i % buttonsPerRow;
            Vector3 position = new Vector3(
                col * buttonSpacing,
                -row * buttonSpacing,
                0
            );
            buttonObj.transform.localPosition = position;

            // Setup button visuals
            Renderer renderer = buttonObj.GetComponent<Renderer>();
            if (renderer != null)
            {
                renderer.material.color = presetColors[i];
            }

            // Add button component
            ColorButton btn = buttonObj.GetComponent<ColorButton>();
            if (btn == null)
            {
                btn = buttonObj.AddComponent<ColorButton>();
            }

            Color color = presetColors[i]; // Capture for closure
            btn.Initialize(color, OnColorSelected);
            colorButtons.Add(btn);
        }
    }

    void OnColorSelected(Color color)
    {
        UpdateSelectedColor(color);

        if (audioSource != null && selectSound != null)
        {
            audioSource.PlayOneShot(selectSound);
        }

        // Haptic feedback on both controllers
        OVRInput.SetControllerVibration(0.3f, 0.1f, OVRInput.Controller.RTouch);
        OVRInput.SetControllerVibration(0.3f, 0.1f, OVRInput.Controller.LTouch);
    }

    void UpdateSelectedColor(Color color)
    {
        currentColor = color;

        if (pianoController != null)
        {
            pianoController.SetCurrentColor(color);
        }

        if (selectedColorLabel != null)
        {
            selectedColorLabel.text = $"Color: {ColorToName(color)}";
            selectedColorLabel.color = color;
        }

        // Highlight selected button
        foreach (var btn in colorButtons)
        {
            btn.SetSelected(btn.ButtonColor == color);
        }
    }

    string ColorToName(Color color)
    {
        if (color == Color.red) return "Red";
        if (color == Color.green) return "Green";
        if (color == Color.blue) return "Blue";
        if (color == Color.yellow) return "Yellow";
        if (color == Color.cyan) return "Cyan";
        if (color == Color.magenta) return "Magenta";
        if (color == Color.white) return "White";
        if (color == Color.black) return "Black";
        return $"RGB({color.r:F1},{color.g:F1},{color.b:F1})";
    }

    public Color GetCurrentColor()
    {
        return currentColor;
    }
}

/// <summary>
/// Individual color button behavior with VR hover/click
/// </summary>
public class ColorButton : MonoBehaviour
{
    public Color ButtonColor { get; private set; }
    private System.Action<Color> onClick;
    private bool isHovered = false;
    private bool isSelected = false;
    private Vector3 originalScale;
    private Renderer buttonRenderer;

    public void Initialize(Color color, System.Action<Color> clickHandler)
    {
        ButtonColor = color;
        onClick = clickHandler;
        originalScale = transform.localScale;
        buttonRenderer = GetComponent<Renderer>();

        // Add collider for raycast
        if (GetComponent<Collider>() == null)
        {
            gameObject.AddComponent<BoxCollider>();
        }
    }

    void Update()
    {
        // Animate scale on hover
        Vector3 targetScale = isHovered || isSelected
            ? originalScale * 1.2f
            : originalScale;

        transform.localScale = Vector3.Lerp(transform.localScale, targetScale, Time.deltaTime * 10f);

        // Visual feedback
        if (buttonRenderer != null)
        {
            if (isSelected)
            {
                buttonRenderer.material.SetFloat("_Emission", 0.5f);
            }
            else if (isHovered)
            {
                buttonRenderer.material.SetFloat("_Emission", 0.2f);
            }
            else
            {
                buttonRenderer.material.SetFloat("_Emission", 0f);
            }
        }
    }

    public void OnHoverEnter()
    {
        isHovered = true;
    }

    public void OnHoverExit()
    {
        isHovered = false;
    }

    public void OnPointerDown()
    {
        onClick?.Invoke(ButtonColor);
    }

    public void SetSelected(bool selected)
    {
        isSelected = selected;
    }
}
