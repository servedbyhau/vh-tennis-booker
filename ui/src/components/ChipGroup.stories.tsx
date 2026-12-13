import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { ChipGroup } from "./ChipGroup";

const meta = {
  title: "Choices/ChipGroup",
  component: ChipGroup,
  args: {
    label: "Môn",
    items: [
      { id: "all", label: "Tất cả" },
      { id: "tennis", label: "Tennis" },
      { id: "pickleball", label: "Pickleball" },
      { id: "basketball", label: "Bóng rổ" },
    ],
    selected: ["all"],
    onChange: () => {},
  },
  render: function Render(args) {
    const [selected, setSelected] = useState(args.selected);
    return <ChipGroup {...args} selected={selected} onChange={setSelected} />;
  },
} satisfies Meta<typeof ChipGroup<string>>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Single: Story = {};
export const Multiple: Story = {
  args: { selectionMode: "multiple", selected: ["tennis", "pickleball"] },
};
export const LabelHidden: Story = { args: { hideLabel: true } };
